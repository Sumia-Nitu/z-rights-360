/* =====================================================================
   Z-Rights 360° — accounts, roles, privacy, accessibility, SMS,
   admin / officer / lawyer-review consoles. Loaded after app.js.
   ===================================================================== */
const needServer = () => `<div class="alert amber">${L('This feature needs the Z-Rights server. Run the project on a computer (node server.js).', 'এই সুবিধার জন্য Z-Rights সার্ভার লাগবে। কম্পিউটারে প্রজেক্ট চালান (node server.js)।')}</div>`;
const roleName = (r) => ({ citizen: L('Citizen', 'নাগরিক'), lawyer: L('Lawyer', 'আইনজীবী'), officer: L('Government officer', 'সরকারি কর্মকর্তা'), admin: L('Administrator', 'প্রশাসক') }[r] || r);

/* ---------- LOGIN (phone + OTP) ---------- */
PAGES.login = {
  html: () => !SERVER() ? `<h1>🔐 ${L('Log in', 'লগইন')}</h1>${needServer()}` : `<h1>🔐 ${L('Log in with your mobile number', 'মোবাইল নম্বর দিয়ে লগইন')}</h1>
    <div class="card" style="max-width:460px"><form id="otpReq"><label for="ph">${L('Mobile number', 'মোবাইল নম্বর')}</label><input id="ph" inputmode="tel" autocomplete="tel" placeholder="01XXXXXXXXX" required><button class="btn" style="margin-top:10px">${L('Send code by SMS', 'এসএমএসে কোড পাঠান')}</button></form>
    <form id="otpVer" hidden><label for="otp">${L('6-digit code', '৬ অঙ্কের কোড')}</label><input id="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required><button class="btn" style="margin-top:10px">${L('Verify & log in', 'যাচাই করে লগইন')}</button></form>
    <p id="otpMsg" class="muted"></p><p class="muted">${L('We store your number encrypted. You can complain anonymously without logging in.', 'আপনার নম্বর এনক্রিপ্ট করে সংরক্ষিত হয়। লগইন ছাড়াও বেনামে অভিযোগ করা যায়।')} <a href="#privacy">${L('Privacy policy', 'গোপনীয়তা নীতি')}</a></p></div>`,
  bind: () => {
    if (!SERVER()) return;
    $('#otpReq').onsubmit = async (e) => { e.preventDefault(); try { const r = await api('/api/auth/request-otp', { method: 'POST', body: { phone: $('#ph').value } }); $('#otpVer').hidden = false; $('#otp').focus(); $('#otpMsg').textContent = r.dev ? L('Developer mode: the code is printed in the server terminal (connect an SMS gateway for real SMS).', 'ডেভেলপার মোড: কোড সার্ভার টার্মিনালে দেখা যাবে (আসল এসএমএসের জন্য গেটওয়ে যুক্ত করুন)।') : L('Code sent.', 'কোড পাঠানো হয়েছে।'); } catch (err) { $('#otpMsg').textContent = err.message; } };
    $('#otpVer').onsubmit = async (e) => { e.preventDefault(); try { const r = await api('/api/auth/verify', { method: 'POST', body: { phone: $('#ph').value, otp: $('#otp').value } }); S.user = r.user; toast(L('Logged in', 'লগইন হয়েছে')); location.hash = 'account'; } catch (err) { $('#otpMsg').textContent = L('Wrong or expired code', 'ভুল বা মেয়াদোত্তীর্ণ কোড'); } };
  }
};

/* ---------- ACCOUNT: profile, NID, lawyer application, export & erase ---------- */
PAGES.account = {
  html: () => {
    if (!SERVER()) return `<h1>👤 ${L('My account', 'আমার অ্যাকাউন্ট')}</h1>${needServer()}`;
    if (!S.user) return `<h1>👤 ${L('My account', 'আমার অ্যাকাউন্ট')}</h1><a class="btn" href="#login">${L('Log in', 'লগইন')}</a>`;
    const u = S.user;
    return `<h1>👤 ${L('My account', 'আমার অ্যাকাউন্ট')}</h1>
    <div class="grid g2">
      <div class="card"><h3>${L('Profile', 'প্রোফাইল')}</h3><p>📱 ${esc(u.phone)} · <span class="badge b-blue">${roleName(u.role)}</span>${u.agency ? ` <span class="badge b-green">${esc(u.agency)}</span>` : ''}</p>
        <label for="nm">${L('Name (optional)', 'নাম (ঐচ্ছিক)')}</label><input id="nm" value="${esc(u.name)}"><button class="btn sm" id="saveNm" style="margin-top:8px">${L('Save', 'সংরক্ষণ')}</button>
        <div class="row" style="margin-top:12px">${u.role === 'admin' ? `<a class="btn sec" href="#admin">🛠 ${L('Admin console', 'প্রশাসক কনসোল')}</a>` : ''}${u.role === 'officer' || u.role === 'admin' ? `<a class="btn sec" href="#officer">🏛 ${L('Officer inbox', 'কর্মকর্তার ইনবক্স')}</a>` : ''}${u.role === 'lawyer' || u.role === 'admin' ? `<a class="btn sec" href="#review">🧑‍⚖️ ${L('Review AI answers', 'এআই উত্তর পর্যালোচনা')}</a><a class="btn sec" href="#kbreview">📚 ${L('Approve legal content', 'আইনি বিষয়বস্তু অনুমোদন')}</a>` : ''}<button class="btn sec" id="logout">${L('Log out', 'লগআউট')}</button></div></div>
      <div class="card"><h3>🪪 ${L('NID verification', 'এনআইডি যাচাই')}</h3><p class="muted">${L('Status', 'অবস্থা')}: <b>${esc(u.nidStatus)}</b>. ${L('Only a one-way hash of your NID is stored, never the number.', 'আপনার এনআইডি নম্বর নয়, শুধু একমুখী হ্যাশ সংরক্ষিত হয়।')}</p>${S.status && !S.status.nidVerification ? `<div class="alert amber">${L('Live NID verification needs an agreement with the Election Commission (NID Wing). Not connected yet.', 'সরাসরি এনআইডি যাচাইয়ের জন্য নির্বাচন কমিশনের (এনআইডি উইং) সাথে চুক্তি লাগবে। এখনো সংযুক্ত নয়।')}</div>` : ''}<input id="nid" inputmode="numeric" placeholder="NID"><input id="dob" type="date" style="margin-top:6px"><button class="btn sm" id="nidBtn" style="margin-top:8px">${L('Verify', 'যাচাই')}</button></div>
      <div class="card"><h3>👩‍⚖️ ${L('Are you a lawyer?', 'আপনি কি আইনজীবী?')}</h3>${u.lawyer ? `<p>${L('Application', 'আবেদন')}: ${esc(u.lawyer.enrolNo)} — ${u.lawyer.verified ? `<span class="badge b-green">✓ ${L('verified', 'যাচাইকৃত')}</span>` : `<span class="badge b-amber">${L('awaiting admin verification', 'প্রশাসকের যাচাইয়ের অপেক্ষায়')}</span>`}</p>` : `<input id="lwName" placeholder="${L('Full name', 'পূর্ণ নাম')}"><input id="lwEnrol" placeholder="${L('Bar Council enrolment no.', 'বার কাউন্সিল সনদ নং')}" style="margin-top:6px"><input id="lwArea" placeholder="${L('District', 'জেলা')}" style="margin-top:6px"><input id="lwSpec" placeholder="${L('Practice area (e.g. land, family)', 'বিশেষজ্ঞতা (যেমন ভূমি, পারিবারিক)')}" style="margin-top:6px"><button class="btn sm" id="lwBtn" style="margin-top:8px">${L('Apply', 'আবেদন')}</button>`}</div>
      <div class="card"><h3>🗄 ${L('Your data rights', 'আপনার উপাত্তের অধিকার')}</h3><p class="muted">${L('Personal Data Protection Act 2026: access (s.11), correction (s.12), erasure (s.13).', 'ব্যক্তিগত উপাত্ত সুরক্ষা আইন ২০২৬: প্রবেশ (১১), সংশোধন (১২), মুছে ফেলা (১৩)।')}</p><div class="row"><button class="btn sec" id="exportBtn">⬇ ${L('Export my data', 'আমার উপাত্ত রপ্তানি')}</button><button class="btn red" id="eraseBtn">🗑 ${L('Delete my account & complaints', 'অ্যাকাউন্ট ও অভিযোগ মুছুন')}</button></div><pre class="draft" id="exportOut" hidden style="max-height:240px;overflow:auto"></pre></div>
    </div>`;
  },
  bind: () => {
    if (!S.user) return;
    $('#saveNm').onclick = async () => { S.user = (await api('/api/me', { method: 'PATCH', body: { name: $('#nm').value } })).user; toast(t('saved')); };
    $('#logout').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); S.user = null; location.hash = 'home'; };
    $('#nidBtn').onclick = async () => { try { const r = await api('/api/me/nid', { method: 'POST', body: { nid: $('#nid').value, dob: $('#dob').value } }); toast(r.message || r.status); } catch (e) { toast(e.message); } };
    const lw = $('#lwBtn'); if (lw) lw.onclick = async () => { try { const r = await api('/api/me/lawyer', { method: 'POST', body: { name: $('#lwName').value, enrolNo: $('#lwEnrol').value, area: $('#lwArea').value, spec: $('#lwSpec').value } }); toast(r.message); await refreshMe(); render(); } catch (e) { toast(e.message); } };
    $('#exportBtn').onclick = async () => { const j = await api('/api/me/export'); const el = $('#exportOut'); el.hidden = false; el.textContent = JSON.stringify(j, null, 2); download('z-rights-my-data.json', el.textContent, 'application/json'); };
    $('#eraseBtn').onclick = async () => { if (!(await confirmBox(L('This permanently deletes your account and all your complaints from the server. Continue?', 'এটি সার্ভার থেকে আপনার অ্যাকাউন্ট ও সব অভিযোগ স্থায়ীভাবে মুছে দেবে। চালিয়ে যাবেন?')))) return; await api('/api/me', { method: 'DELETE' }); S.user = null; toast(L('Deleted', 'মুছে ফেলা হয়েছে')); location.hash = 'home'; };
  }
};

/* ---------- PRIVACY POLICY ---------- */
PAGES.privacy = {
  html: () => `<h1>🔏 ${L('Privacy policy & data protection', 'গোপনীয়তা নীতি ও উপাত্ত সুরক্ষা')}</h1><div class="card" id="pp">
  <p class="muted">${L('Version 1.0 · effective', 'সংস্করণ ১.০ · কার্যকর')} ${N(KB.LAST_VERIFIED)} · ${L('Prepared to follow the Personal Data Protection Act 2026 (Act 63 of 2026). Have it reviewed by a lawyer before public launch.', 'ব্যক্তিগত উপাত্ত সুরক্ষা আইন ২০২৬ (২০২৬ সনের ৬৩ নং আইন) অনুসরণে প্রস্তুত। জনসাধারণের জন্য চালুর আগে আইনজীবী দিয়ে পর্যালোচনা করান।')}</p>
  <h3>1. ${L('What we collect', 'আমরা কী সংগ্রহ করি')}</h3>${list([L('Mobile number (for login) — stored encrypted', 'মোবাইল নম্বর (লগইনের জন্য) — এনক্রিপ্টেড'), L('Complaints and evidence you choose to save on the server — encrypted with AES-256-GCM', 'যে অভিযোগ ও প্রমাণ আপনি সার্ভারে রাখেন — AES-256-GCM এনক্রিপ্টেড'), L('NID: only a one-way hash, never the number', 'এনআইডি: শুধু একমুখী হ্যাশ, নম্বর কখনো নয়'), L('Questions to the AI assistant: phone numbers, ID numbers and e-mails are removed before processing', 'এআই সহকারীর প্রশ্ন: প্রক্রিয়াকরণের আগে ফোন, আইডি নম্বর ও ই-মেইল মুছে ফেলা হয়')])}
  <h3>2. ${L('Why (purpose & consent)', 'কেন (উদ্দেশ্য ও সম্মতি)')}</h3><p>${L('Only to give you legal information and to route your complaint where you ask. A complaint is stored on the server only after you tick the consent box (s.5); complaint data may include sensitive data (criminal allegations, health) which we process only with your explicit consent (s.7). You can withdraw consent at any time by deleting the complaint.', 'শুধু আইনি তথ্য দিতে ও আপনার নির্দেশমতো অভিযোগ পাঠাতে। সম্মতির বক্সে টিক দিলেই অভিযোগ সার্ভারে রাখা হয় (৫); অভিযোগে সংবেদনশীল উপাত্ত (ফৌজদারি অভিযোগ, স্বাস্থ্য) থাকতে পারে যা শুধু আপনার সুস্পষ্ট সম্মতিতে প্রক্রিয়া করা হয় (৭)। অভিযোগ মুছে যেকোনো সময় সম্মতি প্রত্যাহার করা যায়।')}</p>
  <h3>3. ${L('Who can see it', 'কে দেখতে পারে')}</h3>${list([L('You (via login or your secret access code)', 'আপনি (লগইন বা গোপন অ্যাক্সেস কোড দিয়ে)'), L('A government office ONLY after you press "share" and confirm', 'আপনি "শেয়ার" চেপে নিশ্চিত করার পরই কেবল সরকারি দপ্তর'), L('Administrators for security and legal obligations — every view is logged in a tamper-evident audit log and shown to you in "Access history"', 'নিরাপত্তা ও আইনি বাধ্যবাধকতার জন্য প্রশাসক — প্রতিটি দেখা পরিবর্তন-অযোগ্য অডিট লগে থাকে ও "অ্যাক্সেস ইতিহাস"-এ আপনাকে দেখানো হয়'), L('Z-Rights never publishes complaints or names anyone publicly', 'Z-Rights কখনো অভিযোগ প্রকাশ করে না বা কারো নাম প্রকাশ্যে দেয় না')])}
  <h3>4. ${L('How long we keep it', 'কত দিন রাখি')}</h3><p>${L(`Complaints are deleted automatically ${S.status ? S.status.retentionDays : 365} days after their last update (s.18), unless a legal hold applies. Login codes expire in 5 minutes; sessions in 7 days.`, `শেষ হালনাগাদের ${N(S.status ? S.status.retentionDays : 365)} দিন পর অভিযোগ স্বয়ংক্রিয়ভাবে মুছে যায় (১৮), আইনি হোল্ড না থাকলে। লগইন কোড ৫ মিনিটে, সেশন ৭ দিনে মেয়াদোত্তীর্ণ।`)}</p>
  <h3>5. ${L('Your rights', 'আপনার অধিকার')}</h3><p>${L('Access and export (s.11), correction (s.12), withdrawal and erasure (s.13) — use "My account". Complaints to the National Data Management Authority (s.31, once in force).', 'প্রবেশ ও রপ্তানি (১১), সংশোধন (১২), প্রত্যাহার ও মুছে ফেলা (১৩) — "আমার অ্যাকাউন্ট" ব্যবহার করুন। জাতীয় উপাত্ত ব্যবস্থাপনা কর্তৃপক্ষে অভিযোগ (৩১, কার্যকর হলে)।')}</p>
  <h3>6. ${L('Security & breaches', 'নিরাপত্তা ও লঙ্ঘন')}</h3><p>${L('Encryption at rest, HttpOnly cookies, rate limiting, strict security headers and audit logs (s.17). If a breach is likely to cause significant harm, we notify the Authority as required by s.20 and inform affected users.', 'সংরক্ষিত উপাত্ত এনক্রিপশন, HttpOnly কুকি, রেট লিমিট, কঠোর নিরাপত্তা হেডার ও অডিট লগ (১৭)। লঙ্ঘনে উল্লেখযোগ্য ক্ষতির সম্ভাবনা থাকলে ২০ ধারা অনুযায়ী কর্তৃপক্ষকে ও ক্ষতিগ্রস্ত ব্যবহারকারীদের জানানো হবে।')}</p>
  <h3>7. ${L('AI providers & data location', 'এআই সেবাদাতা ও উপাত্তের অবস্থান')}</h3><p>${L('If the operator enables an external AI provider, redacted question text is sent to it; that can be a cross-border transfer (s.29). Operators must check adequacy rules or keep the offline engine.', 'পরিচালক বাইরের এআই সেবা চালু করলে সংশোধিত (ব্যক্তিগত তথ্যবিহীন) প্রশ্ন পাঠানো হয়; এটি আন্তঃসীমান্ত স্থানান্তর হতে পারে (২৯)। পরিচালককে পর্যাপ্ততার নিয়ম দেখতে হবে বা অফলাইন ইঞ্জিন রাখতে হবে।')}</p>
  ${lawHTML({ ...KB.LAW.pd5, text: T(KB.LAW.pd5) })}${lawHTML({ ...KB.LAW.pd11, text: T(KB.LAW.pd11) })}${lawHTML({ ...KB.LAW.pd17, text: T(KB.LAW.pd17) })}
  <div class="row">${speakBtn('pp')}</div></div>`
};

/* ---------- ACCESSIBILITY SETTINGS ---------- */
const A11Y = store.get('zr_a11y', { large: false, contrast: false, simple: false, lite: null });
function applyA11y() {
  const c = document.body.classList; c.toggle('large', !!A11Y.large); c.toggle('contrast', !!A11Y.contrast); c.toggle('simple', !!A11Y.simple); c.toggle('lite', !!A11Y.lite);
}
PAGES.settings = {
  html: () => `<h1>♿ ${L('Accessibility & data saver', 'সহজ ব্যবহার ও ডেটা সাশ্রয়')}</h1><div class="card" style="max-width:560px">
    ${[['large', L('Large text', 'বড় লেখা')], ['contrast', L('High contrast', 'উচ্চ কনট্রাস্ট')], ['simple', L('Simple mode — big buttons, fewer words, read answers aloud (for low literacy)', 'সহজ মোড — বড় বোতাম, কম লেখা, উত্তর পড়ে শোনানো (কম পড়তে পারা ব্যক্তিদের জন্য)')], ['lite', L('Data saver for slow 2G — no web fonts, no OCR download', 'ধীর ২জি-র জন্য ডেটা সাশ্রয় — ওয়েব ফন্ট ও ওসিআর ডাউনলোড নয়')]].map(([k, lbl]) => `<label class="inline big"><input type="checkbox" data-a11y="${k}" ${A11Y[k] ? 'checked' : ''}> ${lbl}</label>`).join('')}
    <p class="muted">${navigator.connection && /2g/.test(navigator.connection.effectiveType || '') ? L('Slow connection detected — data saver was turned on automatically.', 'ধীর সংযোগ শনাক্ত — ডেটা সাশ্রয় স্বয়ংক্রিয়ভাবে চালু।') : ''}</p>
    <h3>📟 ${L('No smartphone?', 'স্মার্টফোন নেই?')}</h3><p>${L('Z-Rights also works by SMS and USSD on any phone once an operator short code is connected. Try the simulator:', 'অপারেটর শর্টকোড যুক্ত হলে যেকোনো ফোনে এসএমএস ও ইউএসএসডি-তে Z-Rights চলবে। সিমুলেটর দেখুন:')} <a href="#sms">${L('SMS / USSD simulator', 'এসএমএস / ইউএসএসডি সিমুলেটর')}</a></p></div>`,
  bind: () => $$('[data-a11y]').forEach((c) => (c.onchange = () => { A11Y[c.dataset.a11y] = c.checked; store.set('zr_a11y', A11Y); if (c.dataset.a11y === 'simple' && c.checked && !S.audio) { S.audio = true; ls.set('zr_audio', '1'); } applyA11y(); shell(); }))
};

/* ---------- SMS / USSD simulator ---------- */
PAGES.sms = {
  html: () => `<h1>📟 ${L('SMS & USSD (feature phones)', 'এসএমএস ও ইউএসএসডি (সাধারণ ফোন)')}</h1><div class="alert blue">${L('A real short code needs an agreement with a mobile operator or SMS aggregator. The server already has the endpoints (/api/sms/inbound and /api/ussd).', 'আসল শর্টকোডের জন্য মোবাইল অপারেটর বা এসএমএস অ্যাগ্রিগেটরের সাথে চুক্তি লাগবে। সার্ভারে এন্ডপয়েন্ট প্রস্তুত (/api/sms/inbound ও /api/ussd)।')}</div>
  <div class="grid g2"><div class="card"><h3>💬 SMS</h3><p class="muted">${L('Try: HELP, LAND, ARREST, RENT, WAGE, CYBER, DV — or জমি, গ্রেফতার, ভাড়া', 'চেষ্টা করুন: জমি, গ্রেফতার, ভাড়া, বেতন, সাইবার, নির্যাতন — বা HELP')}</p><div class="phone" id="smsLog"></div><form id="smsF" class="row"><input id="smsIn" placeholder="SMS"><button class="btn">➤</button></form></div>
  <div class="card"><h3>☎️ USSD *XXX#</h3><div class="phone" id="ussdOut"></div><form id="ussdF" class="row"><input id="ussdIn" placeholder="1"><button class="btn">${L('Send', 'পাঠান')}</button><button type="button" class="btn sec" id="ussdReset">↺</button></form></div></div>`,
  bind: () => {
    const reply = async (text) => { if (SERVER()) { try { return (await api('/api/sms/simulate', { method: 'POST', body: { text } })).reply; } catch {} } const a = E.answer(text, /[ঀ-৿]/.test(text) ? 'bn' : 'en'); return a.laws && a.laws.length ? `${a.title}: ${a.laws[0].act} ${a.laws[0].sec}. 16699` : 'Reply HELP. Emergency 999.'; };
    $('#smsF').onsubmit = async (e) => { e.preventDefault(); const v = $('#smsIn').value.trim(); if (!v) return; $('#smsLog').insertAdjacentHTML('beforeend', `<div class="sms me">${esc(v)}</div>`); $('#smsIn').value = ''; const r = await reply(v); $('#smsLog').insertAdjacentHTML('beforeend', `<div class="sms">${esc(r)}</div>`); if (S.audio) speak(r); };
    let path = [];
    const ussd = async () => { let out; if (SERVER()) { try { out = await fetch('/api/ussd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: path.join('*') }) }).then((r) => r.text()); } catch {} } $('#ussdOut').textContent = out || L('Needs the server', 'সার্ভার লাগবে'); if (out && out.startsWith('END')) path = []; };
    $('#ussdF').onsubmit = (e) => { e.preventDefault(); path.push($('#ussdIn').value.trim()); $('#ussdIn').value = ''; ussd(); };
    $('#ussdReset').onclick = () => { path = []; ussd(); }; ussd();
  }
};

/* ---------- LAWYER REVIEW QUEUE ---------- */
PAGES.review = {
  html: () => `<h1>🧑‍⚖️ ${L('Lawyer review of AI answers', 'এআই উত্তরের আইনজীবী পর্যালোচনা')}</h1>${!SERVER() ? needServer() : ''}<div id="rvBox">${t('loading')}</div>`,
  bind: async () => {
    if (!SERVER()) return;
    let data; try { data = await api('/api/reviews?status=' + (S.rvStatus || 'pending')); } catch (e) { $('#rvBox').innerHTML = `<div class="alert red">${esc(e.message)}</div>`; return; }
    $('#rvBox').innerHTML = `<div class="row">${['pending', 'approved', 'corrected', 'rejected'].map((s) => `<button class="chip ${(S.rvStatus || 'pending') === s ? 'on' : ''}" data-rvs="${s}">${s} (${N(data.stats[s])})</button>`).join('')}<span class="badge b-red">⚠️ ${L('flagged citations', 'সন্দেহজনক ধারা')}: ${N(data.stats.flagged)}</span></div>` +
      (data.items.length ? data.items.map((r) => `<div class="card" style="margin-top:10px"><div class="row"><b>${esc(r.question)}</b><span class="spacer"></span><span class="badge b-blue">${r.lang}</span><span class="badge ${r.confidence === 'strong' ? 'b-green' : 'b-amber'}">${r.confidence}</span></div>${r.flagged ? `<div class="alert red">⚠️ ${L('Citations not in the verified KB', 'যাচাইকৃত তালিকায় নেই এমন ধারা')}: ${list(r.unknownCitations.map((c) => c.snippet))}</div>` : ''}<textarea id="ans-${r.id}" style="min-height:160px">${esc(r.answer)}</textarea><input id="note-${r.id}" placeholder="${L('Reviewer note', 'পর্যালোচকের মন্তব্য')}" style="margin-top:6px">${r.status === 'pending' ? `<div class="row" style="margin-top:8px"><button class="btn sm" data-rvd="approved" data-id="${r.id}">✓ ${L('Approve', 'অনুমোদন')}</button><button class="btn sec sm" data-rvd="corrected" data-id="${r.id}">✎ ${L('Save correction', 'সংশোধন সংরক্ষণ')}</button><button class="btn red sm" data-rvd="rejected" data-id="${r.id}">✕ ${L('Reject', 'বাতিল')}</button></div>` : `<p class="muted">${esc(r.status)} · ${esc(r.reviewedAt || '')} ${esc(r.note || '')}</p>`}</div>`).join('') : `<p class="muted">${L('Nothing here.', 'কিছু নেই।')}</p>`);
    $$('[data-rvs]').forEach((b) => (b.onclick = () => { S.rvStatus = b.dataset.rvs; render(); }));
    $$('[data-rvd]').forEach((b) => (b.onclick = async () => { const id = b.dataset.id; await api('/api/reviews/' + id, { method: 'POST', body: { decision: b.dataset.rvd, note: $('#note-' + id).value, correctedText: $('#ans-' + id).value } }); toast(t('saved')); render(); }));
  }
};

/* ---------- GOVERNMENT OFFICER INBOX ---------- */
PAGES.officer = {
  html: () => `<h1>🏛 ${L('Officer inbox', 'কর্মকর্তার ইনবক্স')}</h1>${!SERVER() ? needServer() : `<p class="muted">${L('You only see complaints that citizens chose to share with your office. Every open is logged and visible to the citizen.', 'নাগরিকরা আপনার দপ্তরের সাথে যে অভিযোগ শেয়ার করেছেন শুধু সেগুলো দেখবেন। প্রতিটি খোলা লগ হয় ও নাগরিক দেখতে পান।')}</p>`}<div id="ofBox"></div>`,
  bind: async () => {
    if (!SERVER()) return;
    let rows; try { rows = await api('/api/officer/complaints'); } catch (e) { $('#ofBox').innerHTML = `<div class="alert red">${esc(e.message)}</div>`; return; }
    $('#ofBox').innerHTML = rows.length ? rows.map((c) => `<div class="card" style="margin-bottom:10px"><div class="row"><b>${esc(c.ref)}</b><span class="badge b-blue">${esc(c.category)}</span><span class="spacer"></span>${esc(c.district)} · ${esc(String(c.submittedAt).slice(0, 10))}</div><button class="chip" data-ofopen="${esc(c.ref)}">👁 ${L('Open', 'খুলুন')}</button><div class="row" style="margin-top:8px"><input placeholder="${L('Official GD/FIR/GRS number', 'সরকারি জিডি/এজাহার/জিআরএস নম্বর')}" id="of-${esc(c.ref)}" value="${esc(c.official ? c.official.ref : '')}"><select id="ofs-${esc(c.ref)}"><option value="received">received</option><option value="progress">in progress</option><option value="resolved">resolved</option></select><button class="btn sm" data-ofset="${esc(c.ref)}">✓ ${L('Record official status', 'সরকারি অবস্থা লিপিবদ্ধ')}</button></div><div id="ofv-${esc(c.ref)}"></div></div>`).join('') : `<p class="muted">${L('No complaints shared with your office.', 'আপনার দপ্তরের সাথে কোনো অভিযোগ শেয়ার হয়নি।')}</p>`;
    $$('[data-ofopen]').forEach((b) => (b.onclick = async () => { const c = await api('/api/complaints/' + b.dataset.ofopen); $('#ofv-' + b.dataset.ofopen).innerHTML = `<pre class="draft">${esc(JSON.stringify({ date: c.date, location: c.location, description: c.description, witness: c.witness, complainant: c.anonymous ? 'anonymous' : { name: c.name, phone: c.phone }, evidence: c.evidence.map((e) => e.name) }, null, 2))}</pre>`; }));
    $$('[data-ofset]').forEach((b) => (b.onclick = async () => { const r = b.dataset.ofset; await api('/api/complaints/' + r, { method: 'PATCH', body: { officialRef: $('#of-' + r).value, officialStatus: $('#ofs-' + r).value } }); toast(t('saved')); }));
  }
};

/* ---------- ADMIN CONSOLE ---------- */
PAGES.admin = {
  html: () => `<h1>🛠 ${L('Admin console', 'প্রশাসক কনসোল')}</h1>${!SERVER() ? needServer() : ''}<div id="adBox">${t('loading')}</div>`,
  bind: async () => {
    if (!SERVER()) return;
    let usersL, aud; try { [usersL, aud] = await Promise.all([api('/api/admin/users'), api('/api/admin/audit')]); } catch (e) { $('#adBox').innerHTML = `<div class="alert red">${esc(e.message)}</div>`; return; }
    const ints = (S.status && S.status.integrations) || [];
    $('#adBox').innerHTML = `<div class="grid g2">
      <div class="card"><h3>👥 ${L('Users & roles', 'ব্যবহারকারী ও ভূমিকা')}</h3><table class="stack"><tr><th>${L('Phone', 'ফোন')}</th><th>${L('Role', 'ভূমিকা')}</th><th>${L('Agency', 'দপ্তর')}</th><th>${L('Lawyer', 'আইনজীবী')}</th></tr>${usersL.map((x) => `<tr><td>${esc(x.phone)}</td><td><select data-role="${x.id}">${['citizen', 'lawyer', 'officer', 'admin'].map((r) => `<option ${x.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></td><td><select data-agency="${x.id}"><option value="">—</option>${ints.map((i) => `<option ${x.agency === i.id ? 'selected' : ''}>${i.id}</option>`).join('')}</select></td><td>${x.lawyer ? `${esc(x.lawyer.enrolNo)} <button class="chip ${x.lawyer.verified ? 'on' : ''}" data-lv="${x.id}" data-v="${x.lawyer.verified ? 0 : 1}">${x.lawyer.verified ? '✓' : L('verify', 'যাচাই')}</button>` : '—'}</td></tr>`).join('')}</table><p class="muted">${L('Verify a lawyer only after checking the enrolment with the Bangladesh Bar Council.', 'বাংলাদেশ বার কাউন্সিলে সনদ মিলিয়েই আইনজীবী যাচাই করুন।')}</p></div>
      <div class="card"><h3>🧾 ${L('Audit log', 'অডিট লগ')}</h3><p>${aud.chain.ok ? `<span class="badge b-green">✓ ${L('hash chain intact', 'হ্যাশ চেইন অক্ষত')} (${N(aud.chain.entries)})</span>` : `<span class="badge b-red">✕ ${L('TAMPERING DETECTED at entry', 'পরিবর্তন শনাক্ত, এন্ট্রি')} ${aud.chain.brokenAt}</span>`}</p><div style="max-height:320px;overflow:auto"><table><tr><th>${L('Time', 'সময়')}</th><th>${L('Actor', 'কর্তা')}</th><th>${L('Action', 'কাজ')}</th><th>${L('Target', 'লক্ষ্য')}</th></tr>${aud.entries.map((e) => `<tr><td>${esc(e.at.slice(0, 19))}</td><td>${esc(String(e.actor).slice(0, 10))}</td><td>${esc(e.action)}</td><td>${esc(e.target || '')}</td></tr>`).join('')}</table></div></div>
      <div class="card"><h3>📰 ${L('Add gazette entry', 'গেজেট এন্ট্রি যোগ')}</h3><input id="gD" type="date"><input id="gN" placeholder="${L('Gazette no.', 'গেজেট নং')}" style="margin-top:6px"><input id="gM" placeholder="${L('Ministry / division', 'মন্ত্রণালয় / বিভাগ')}" style="margin-top:6px"><input id="gS" placeholder="${L('Subject (English)', 'বিষয় (ইংরেজি)')}" style="margin-top:6px"><input id="gSb" placeholder="${L('Subject (Bangla)', 'বিষয় (বাংলা)')}" style="margin-top:6px"><input id="gP" placeholder="https://dpp.gov.bd/... (PDF)" style="margin-top:6px"><button class="btn sm" id="gAdd" style="margin-top:8px">${L('Add', 'যোগ')}</button></div>
      <div class="card"><h3>📈 ${L('Import official statistics', 'সরকারি পরিসংখ্যান আমদানি')}</h3><input id="sT" placeholder="${L('Title', 'শিরোনাম')}"><input id="sSrc" placeholder="${L('Official source URL', 'সরকারি সূত্রের URL')}" style="margin-top:6px"><input id="sD" type="date" style="margin-top:6px"><textarea id="sRows" placeholder="label,value&#10;Dhaka,120" style="margin-top:6px"></textarea><button class="btn sm" id="sAdd" style="margin-top:8px">${L('Import', 'আমদানি')}</button></div>
      <div class="card"><h3>🏛 ${L('Government integrations', 'সরকারি সংযোগ')}</h3><table><tr><th>${L('Office', 'দপ্তর')}</th><th>${L('Mode', 'মোড')}</th></tr>${ints.map((i) => `<tr><td>${esc(T(i.name))}</td><td><span class="badge ${i.mode === 'api' ? 'b-green' : 'b-amber'}">${i.mode === 'api' ? L('live API', 'লাইভ এপিআই') : L('manual package (needs agreement)', 'ম্যানুয়াল প্যাকেজ (চুক্তি প্রয়োজন)')}</span></td></tr>`).join('')}</table><p class="muted">${L('Set ZR_INT_&lt;NAME&gt;_URL/KEY/SECRET in .env after signing a data-sharing agreement.', 'তথ্য-বিনিময় চুক্তির পর .env-এ ZR_INT_&lt;NAME&gt;_URL/KEY/SECRET দিন।')}</p></div>
      <div class="card"><h3>🧑‍⚖️ ${L('Lawyer approvals', 'আইনজীবীর অনুমোদন')}</h3><p class="muted">${L('Download the approvals and replace public/kb-approvals.js, then run node build-phone.js so the phone version shows the badges too.', 'অনুমোদন ডাউনলোড করে public/kb-approvals.js প্রতিস্থাপন করুন, তারপর node build-phone.js চালান যাতে ফোন সংস্করণেও ব্যাজ দেখা যায়।')}</p><a class="btn sec sm" href="/api/kb-reviews/export.js">⬇ ${L('Export approvals', 'অনুমোদন রপ্তানি')}</a></div>
      <div class="card"><h3>🗑 ${L('Data retention', 'উপাত্ত সংরক্ষণকাল')}</h3><p>${L('Complaints older than', 'এর চেয়ে পুরোনো অভিযোগ')} ${N(S.status ? S.status.retentionDays : 365)} ${L('days are deleted daily.', 'দিন প্রতিদিন মুছে ফেলা হয়।')}</p><button class="btn sec sm" id="retRun">${L('Run now', 'এখনই চালান')}</button></div>
    </div>`;
    const upd = async (id, body) => { await api('/api/admin/users/' + id, { method: 'PATCH', body }); toast(t('saved')); };
    $$('[data-role]').forEach((s) => (s.onchange = () => upd(s.dataset.role, { role: s.value })));
    $$('[data-agency]').forEach((s) => (s.onchange = () => upd(s.dataset.agency, { agency: s.value || null })));
    $$('[data-lv]').forEach((b) => (b.onclick = async () => { await upd(b.dataset.lv, { lawyerVerified: b.dataset.v === '1' }); render(); }));
    $('#gAdd').onclick = async () => { try { await api('/api/admin/gazettes', { method: 'POST', body: { date: $('#gD').value, no: $('#gN').value, ministry: $('#gM').value, subject: $('#gS').value, subjectBn: $('#gSb').value, pdf: $('#gP').value } }); toast(t('saved')); } catch (e) { toast(e.message); } };
    $('#sAdd').onclick = async () => { try { const rows = $('#sRows').value.split('\n').map((l) => l.split(',')).filter((r) => r.length >= 2 && r[0] !== 'label').map(([label, value]) => ({ label, value })); await api('/api/admin/stats', { method: 'POST', body: { title: $('#sT').value, source: $('#sSrc').value, date: $('#sD').value, rows } }); toast(t('saved')); } catch (e) { toast(e.message); } };
    $('#retRun').onclick = async () => { const r = await api('/api/admin/retention/run', { method: 'POST' }); toast(`${r.removed} removed`); };
  }
};

/* ---------- LAWYER: approve knowledge-base content ---------- */
PAGES.kbreview = {
  html: () => {
    if (!SERVER()) return `<h1>📚 ${L('Approve legal content', 'আইনি বিষয়বস্তু অনুমোদন')}</h1>${needServer()}`;
    const items = [
      ...Object.values(KB.LAW).map((l) => ({ id: 'law:' + l.id, group: l.act, title: `${l.act} — ${l.sec}`, text: T(l), url: l.url })),
      ...KB.RIGHTS.map((r) => ({ id: 'right:' + r.id, group: L('Citizen rights pages', 'নাগরিক অধিকার পাতা'), title: T(r.title), text: T(r.what), url: '#right-' + r.id })),
      ...['mutation', 'ldtax', 'checklist', 'scam'].map((k) => ({ id: 'land:' + k, group: L('Land guides', 'ভূমি নির্দেশিকা'), title: { mutation: L('Mutation guide', 'নামজারি গাইড'), ldtax: L('Land tax guide', 'খাজনা গাইড'), checklist: L('Record checklist', 'রেকর্ড চেকলিস্ট'), scam: L('Scam warning signs', 'প্রতারণার সংকেত') }[k], text: (T(KB.LAND[k]) || []).join(' • '), url: '#land' })),
      { id: 'land:inheritance', group: L('Land guides', 'ভূমি নির্দেশিকা'), title: L('Inheritance calculator rules', 'উত্তরাধিকার ক্যালকুলেটরের নিয়ম'), text: L('Simplified Hanafi shares + MFLO 1961 s.4; Christian per Succession Act 1925; Hindu: guidance only.', 'সরলীকৃত হানাফি অংশ + মুসলিম পারিবারিক আইন ১৯৬১ ধারা ৪; খ্রিস্টান উত্তরাধিকার আইন ১৯২৫; হিন্দু: শুধু নির্দেশনা।'), url: '#land' }
    ];
    S.kbItems = items;
    const ap = APPROVALS(); const done = items.filter((i) => ap[i.id] && ap[i.id].status === 'approved').length;
    const q = (S.kbFilter || '').toLowerCase();
    return `<h1>📚 ${L('Approve legal content', 'আইনি বিষয়বস্তু অনুমোদন')}</h1>
      <div class="alert blue">${L('Read each summary against the official text (link), then Approve or Flag. Your name and Bar enrolment number appear on the website next to approved items.', 'প্রতিটি সারসংক্ষেপ সরকারি পাঠের (লিংক) সাথে মিলিয়ে অনুমোদন বা চিহ্নিত করুন। অনুমোদিত বিষয়ের পাশে ওয়েবসাইটে আপনার নাম ও বার সনদ নম্বর দেখাবে।')}</div>
      <div class="card"><b>${L('Progress', 'অগ্রগতি')}: ${N(done)} / ${N(items.length)}</b><div class="track" style="height:12px;background:#eef3f1;border-radius:6px;margin-top:6px"><div class="fill" style="height:12px;border-radius:6px;background:var(--green);width:${(done / items.length) * 100}%"></div></div>
      <input id="kbQ" placeholder="${L('Search', 'খুঁজুন')}" value="${esc(S.kbFilter || '')}" style="margin-top:10px"></div>
      ${items.filter((i) => !q || (i.title + i.text + i.group).toLowerCase().includes(q)).map((i) => `<div class="card" style="margin-top:10px"><div class="row"><b>${esc(i.title)}</b><span class="spacer"></span>${approvalBadge(i.id)}</div><p>${esc(i.text)}</p><a href="${esc(i.url)}" target="${i.url.startsWith('#') ? '_self' : '_blank'}" rel="noopener">${i.url.startsWith('#') ? L('Open page', 'পাতা খুলুন') : L('Official text ↗', 'সরকারি পাঠ ↗')}</a><div class="row" style="margin-top:8px"><input id="kn-${i.id.replace(/\W/g, '_')}" placeholder="${L('Note (required when flagging)', 'মন্তব্য (চিহ্নিত করলে আবশ্যক)')}"><button class="btn sm" data-kb="${i.id}" data-st="approved">✓ ${L('Approve', 'অনুমোদন')}</button><button class="btn red sm" data-kb="${i.id}" data-st="needs_change">⚠ ${L('Flag', 'চিহ্নিত')}</button></div></div>`).join('')}`;
  },
  bind: () => {
    const qi = $('#kbQ'); if (qi) qi.onchange = () => { S.kbFilter = qi.value; render(); };
    $$('[data-kb]').forEach((b) => (b.onclick = async () => {
      const id = b.dataset.kb; const note = $('#kn-' + id.replace(/\W/g, '_')).value.trim();
      if (b.dataset.st === 'needs_change' && !note) return toast(L('Please write what needs to change', 'কী পরিবর্তন লাগবে লিখুন'));
      try { const r = await api('/api/kb-reviews', { method: 'POST', body: { id, status: b.dataset.st, note } }); S.kbReviews = { ...(S.kbReviews || {}), [id]: r }; toast(t('saved')); render(); } catch (e) { toast(e.message); }
    }));
  }
};

/* ---------- public: legal reviewers panel (shown on Find a Lawyer) ---------- */
function reviewersHTML() {
  const ap = APPROVALS(); const by = {};
  Object.values(ap).forEach((a) => { if (a.status === 'approved' && a.lawyerName) { const k = a.lawyerName + '|' + a.enrolNo; by[k] = (by[k] || 0) + 1; } });
  const total = Object.keys(KB.LAW).length + KB.RIGHTS.length + 5;
  const ent = Object.entries(by);
  return `<div class="card" style="margin-bottom:12px"><h3>🧑‍⚖️ ${L('Legal reviewers of Z-Rights content', 'Z-Rights বিষয়বস্তুর আইনি পর্যালোচক')}</h3>${ent.length ? ent.map(([k, n]) => { const [name, enrol] = k.split('|'); return `<p>✓ <b>${L('Adv. ', 'অ্যাড. ')}${esc(name)}</b>${enrol ? ` — ${L('Bar enrolment', 'বার সনদ')} ${esc(enrol)}` : ''} · ${L('approved', 'অনুমোদন করেছেন')} ${N(n)} / ${N(total)} ${L('items', 'বিষয়')}</p>`; }).join('') : `<p class="muted">${L('No content has been approved by a lawyer yet.', 'এখনো কোনো বিষয়বস্তু আইনজীবী অনুমোদন করেননি।')}</p>`}<small class="muted">${L('Approval means the reviewer checked the plain-language summary against the official text. It is not legal advice for your specific case.', 'অনুমোদন মানে পর্যালোচক সহজ সারসংক্ষেপটি সরকারি পাঠের সাথে মিলিয়েছেন। এটি আপনার নির্দিষ্ট বিষয়ে আইনি পরামর্শ নয়।')}</small></div>`;
}

/* ======================= START ======================= */
async function refreshMe() { try { const st = await api('/api/status'); S.status = st; S.ai = st.ai || 'offline'; S.user = st.user || null; S.kbReviews = { ...(window.ZKB_APPROVALS || {}), ...(await api('/api/kb-reviews')) }; } catch { S.ai = 'offline'; } }
if (navigator.connection && /2g/.test(navigator.connection.effectiveType || '') && A11Y.lite === null) { A11Y.lite = true; store.set('zr_a11y', A11Y); }
if (A11Y.lite) { const f = document.querySelector('link[href*="fonts.googleapis"]'); if (f) f.remove(); }
applyA11y();
if (SERVER() && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
render();
refreshMe().then(() => { const pg = route().page; if (pg !== 'assistant') render(); else shell(); });
