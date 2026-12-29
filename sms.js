/* =====================================================================
   Z-Rights 360° — SMS & USSD access for feature phones / no internet
   ---------------------------------------------------------------------
   Connect a Bangladeshi SMS/USSD aggregator (a short code needs an
   agreement with mobile operators / an aggregator). Point its inbound
   webhook at:
     POST /api/sms/inbound   { from, text }          -> { reply }
     POST /api/ussd          { sessionId, phone, text } -> "CON ..." / "END ..."
   Outbound OTP SMS: set SMS_PROVIDER=http and SMS_HTTP_URL with
   {to} and {text} placeholders (e.g. your aggregator's send API).
   Default SMS_PROVIDER=console prints SMS to the server terminal (dev only).
   ===================================================================== */
const S = require('./security');

const isBn = (t) => /[ঀ-৿]/.test(t);
const KEYWORDS = {
  HELP: ['help', 'সাহায্য', 'হেল্প'], LAND: ['land', 'jomi', 'জমি', 'ভূমি'], ARREST: ['arrest', 'police', 'গ্রেফতার', 'পুলিশ'], RENT: ['rent', 'bhara', 'ভাড়া'],
  WAGE: ['wage', 'salary', 'বেতন', 'মজুরি'], CYBER: ['cyber', 'blackmail', 'সাইবার', 'ব্ল্যাকমেইল'], DV: ['dv', 'violence', 'নির্যাতন', 'সহিংসতা'], STATUS: ['status', 'অবস্থা']
};
const REPLIES = {
  HELP: { en: 'Z-Rights: reply LAND, ARREST, RENT, WAGE, CYBER, DV or STATUS <ref>. Emergency 999. Women/children 109. Free legal aid 16699.', bn: 'Z-Rights: লিখুন জমি, গ্রেফতার, ভাড়া, বেতন, সাইবার, নির্যাতন বা অবস্থা <রেফ>। জরুরি ৯৯৯। নারী/শিশু ১০৯। আইনি সহায়তা ১৬৬৯৯।' },
  LAND: { en: 'Land grabbed? Apply to Executive Magistrate (Land Crime Act 2023 s.8, decided in 3 months). Suit s.9 Specific Relief Act within 6 months. Help 16122 / 16699.', bn: 'জমি দখল? এক্সিকিউটিভ ম্যাজিস্ট্রেটের কাছে আবেদন (ভূমি অপরাধ আইন ২০২৩ ধারা ৮, ৩ মাসে নিষ্পত্তি)। ৬ মাসের মধ্যে সুনির্দিষ্ট প্রতিকার আইন ধারা ৯। ১৬১২২/১৬৬৯৯।' },
  ARREST: { en: 'Arrest: you must be told the reason, family informed within 24h, produced before Magistrate within 24h (Const. Art 33, CrPC 46A, 61). Remand max 15 days total. Legal aid 16699.', bn: 'গ্রেফতার: কারণ জানাতে হবে, ২৪ ঘণ্টায় পরিবারকে জানাতে ও ম্যাজিস্ট্রেটের সামনে হাজির করতে হবে (সংবিধান ৩৩, ফৌ.কা. ৪৬ক, ৬১)। রিমান্ড সর্বমোট ১৫ দিন। ১৬৬৯৯।' },
  RENT: { en: 'Paying rent? You generally cannot be evicted (Rent Control Act 1991 s.18). Get receipts (s.13). If rent refused, deposit with Rent Controller (s.19). 16699.', bn: 'ভাড়া দিচ্ছেন? সাধারণত উচ্ছেদ করা যাবে না (বাড়ি ভাড়া আইন ১৯৯১ ধারা ১৮)। রসিদ নিন (১৩)। ভাড়া না নিলে নিয়ন্ত্রকের কাছে জমা দিন (১৯)। ১৬৬৯৯।' },
  WAGE: { en: 'Wages due within 7 working days (Labour Act s.123). Written grievance within 30 days, then Labour Court (s.33). Help 16699.', bn: 'মজুরি ৭ কর্মদিবসে দিতে হবে (শ্রম আইন ১২৩)। ৩০ দিনে লিখিত অভিযোগ, তারপর শ্রম আদালত (৩৩)। ১৬৬৯৯।' },
  CYBER: { en: 'Online blackmail/harassment is an offence (Cyber Suraksha Ain 2026 s.25). Do not pay. Keep screenshots. File GD at police station. 999.', bn: 'অনলাইন ব্ল্যাকমেইল/হয়রানি অপরাধ (সাইবার সুরক্ষা আইন ২০২৬ ধারা ২৫)। টাকা দেবেন না। স্ক্রিনশট রাখুন। থানায় জিডি। ৯৯৯।' },
  DV: { en: 'Violence at home? Call 999 or 109. You can get a protection order (Domestic Violence Act 2010 s.11, s.14). Free legal aid 16699.', bn: 'ঘরে নির্যাতন? ৯৯৯ বা ১০৯। সুরক্ষা আদেশ পেতে পারেন (পারিবারিক সহিংসতা আইন ২০১০ ধারা ১১, ১৪)। আইনি সহায়তা ১৬৬৯৯।' }
};

function detect(text) {
  const t = String(text || '').toLowerCase().trim();
  for (const [k, words] of Object.entries(KEYWORDS)) if (words.some((w) => t.startsWith(w) || t === w)) return k;
  return null;
}

function handleSms(from, text, ENGINE, complaintsLookup) {
  const lang = isBn(text) ? 'bn' : 'en';
  const kw = detect(text);
  if (kw === 'STATUS') {
    const ref = (String(text).match(/ZR-\d{4}-[A-F0-9]{6}/i) || [])[0];
    const c = ref && complaintsLookup(ref.toUpperCase(), from);
    if (!c) return lang === 'bn' ? 'রেফারেন্স পাওয়া যায়নি বা এই নম্বরের সাথে যুক্ত নয়।' : 'Reference not found or not linked to this phone number.';
    return (lang === 'bn' ? `${c.ref}: অবস্থা ${c.status}` : `${c.ref}: status ${c.status}`) + (c.official && c.official.ref ? ` | Official: ${c.official.ref}` : '');
  }
  if (kw) return REPLIES[kw][lang];
  if (ENGINE.isEmergency(text)) return lang === 'bn' ? 'বিপদে থাকলে এখনই ৯৯৯ (নারী/শিশু ১০৯)-এ ফোন করুন।' : 'If you are in danger call 999 now (women/children 109).';
  const a = ENGINE.answer(text, lang);
  if (a.kind === 'clarify') return REPLIES.LAND[lang];
  if (!a.laws || !a.laws.length) return REPLIES.HELP[lang];
  const law = a.laws[0];
  return `${a.title}: ${law.act} ${law.sec}. ${(a.authority || [])[0] || ''}. 16699`.slice(0, 300);
}

/* USSD menu (Africa's-Talking-style "text" = "1*2") */
function handleUssd(text) {
  const p = String(text || '').split('*').filter(Boolean);
  if (!p.length) return 'CON Z-Rights 360\n1 Emergency\n2 Land\n3 Arrest\n4 Rent\n5 Wages\n6 Cyber\n7 Domestic violence\n8 বাংলা';
  const bn = p[0] === '8'; const choice = bn ? p[1] : p[0];
  if (bn && !choice) return 'CON Z-Rights ৩৬০\n1 জরুরি\n2 জমি\n3 গ্রেফতার\n4 ভাড়া\n5 মজুরি\n6 সাইবার\n7 পারিবারিক সহিংসতা';
  const map = { 1: null, 2: 'LAND', 3: 'ARREST', 4: 'RENT', 5: 'WAGE', 6: 'CYBER', 7: 'DV' };
  if (choice === '1') return bn ? 'END জরুরি ৯৯৯, নারী/শিশু ১০৯, শিশু ১০৯৮, আইনি সহায়তা ১৬৬৯৯' : 'END Emergency 999, Women/children 109, Child 1098, Legal aid 16699';
  const k = map[choice]; if (!k) return bn ? 'END ভুল নির্বাচন' : 'END Invalid choice';
  return 'END ' + REPLIES[k][bn ? 'bn' : 'en'];
}

/* outbound SMS (OTP etc.) */
async function sendSms(to, text) {
  const provider = process.env.SMS_PROVIDER || 'console';
  if (provider === 'console') { console.log(`\n  📱 [DEV SMS to ${S.maskPhone(to)}] ${text}\n`); return { ok: true, dev: true }; }
  if (provider === 'http') {
    const url = String(process.env.SMS_HTTP_URL || '').replace('{to}', encodeURIComponent(to)).replace('{text}', encodeURIComponent(text));
    const r = await fetch(url, { method: process.env.SMS_HTTP_METHOD || 'GET' });
    return { ok: r.ok };
  }
  throw new Error('Unknown SMS_PROVIDER');
}

module.exports = { handleSms, handleUssd, sendSms };
