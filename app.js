/* =====================================================================
   Z-Rights 360° — front-end application (vanilla JS, no build step)
   ===================================================================== */
const KB = window.ZKB, E = window.ZEngine;
const ARTIFACT = !!window.ZR_ARTIFACT; // true in the phone/claude.ai version (sandboxed, no server)
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const MEM = {};
const ss = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return MEM[k] ?? null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { MEM[k] = v; } }, del: (k) => { try { ss.del(k); } catch {} delete MEM[k]; } };
function confirmBox(msg) { // in-page dialog (browser confirm() is blocked in some viewers)
  return new Promise((res) => {
    const d = document.createElement('div'); d.className = 'modal';
    d.innerHTML = `<div class="card"><p></p><div class="row"><button class="btn" data-ok>✓ OK</button><button class="btn sec" data-no>✕</button></div></div>`;
    d.querySelector('p').textContent = msg; document.body.appendChild(d);
    d.onclick = (e) => { if (e.target.closest('[data-ok]')) { d.remove(); res(true); } else if (e.target.closest('[data-no]') || e.target === d) { d.remove(); res(false); } };
  });
}
const S = {
  lang: ls.get('zr_lang') || 'en',
  audio: ls.get('zr_audio') === '1',
  ai: 'offline', history: [], tabs: {}, quiz: { i: 0, score: 0, done: false, answered: null }
};
const t = (k) => (I18N[S.lang] && I18N[S.lang][k] !== undefined ? I18N[S.lang][k] : I18N.en[k] !== undefined ? I18N.en[k] : k);
const T = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? (o[S.lang] || o.en) : o);
const L = (en, bn) => (S.lang === 'bn' ? bn : en);
const N = (n) => (S.lang === 'bn' ? E.toBnDigits(n) : String(n));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Storage full'); } } };
/* server API (not available in the single-file phone version) */
async function api(path, opts = {}) {
  if (ARTIFACT || location.protocol === 'file:') throw new Error('offline');
  const r = await fetch(path, { method: opts.method || 'GET', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-ZR': '1', ...(opts.headers || {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Request failed'), { status: r.status });
  return j;
}
const SERVER = () => !ARTIFACT && location.protocol !== 'file:';
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2200); }
const DISTRICTS = ['Dhaka', 'Chattogram', 'Sylhet', 'Rajshahi', 'Khulna', 'Barishal', 'Rangpur', 'Mymensingh', 'Cumilla', 'Gazipur', 'Narayanganj', 'Bogura', 'Cox\'s Bazar', 'Jashore', 'Other'];

/* ======================= AUDIO (text-to-speech + voice input) ======================= */
let voices = [];
if ('speechSynthesis' in window) { const lv = () => (voices = speechSynthesis.getVoices()); lv(); speechSynthesis.onvoiceschanged = lv; }
function speak(text) {
  if (!('speechSynthesis' in window)) return toast(L('Audio not supported in this browser', 'এই ব্রাউজারে অডিও সমর্থিত নয়'));
  speechSynthesis.cancel();
  const clean = String(text).replace(/[#*_>`|]/g, ' ').replace(/https?:\/\/\S+/g, '').slice(0, 4000);
  const u = new SpeechSynthesisUtterance(clean);
  const want = S.lang === 'bn' ? 'bn' : 'en';
  const v = voices.find((x) => x.lang.toLowerCase().startsWith(want));
  u.lang = S.lang === 'bn' ? 'bn-BD' : 'en-US';
  if (v) u.voice = v; else if (S.lang === 'bn') toast('বাংলা ভয়েস পাওয়া যায়নি — ডিভাইসে Bangla TTS ইনস্টল করুন বা Chrome ব্যবহার করুন');
  u.rate = 0.95; speechSynthesis.speak(u);
}
function stopSpeak() { if ('speechSynthesis' in window) speechSynthesis.cancel(); }
function listen(onText, btn) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast(L('Voice input needs Chrome/Edge', 'ভয়েস ইনপুটের জন্য Chrome/Edge ব্যবহার করুন'));
  const r = new SR(); r.lang = S.lang === 'bn' ? 'bn-BD' : 'en-US'; r.interimResults = false;
  btn && btn.classList.add('rec');
  r.onresult = (e) => onText(e.results[0][0].transcript);
  r.onend = () => btn && btn.classList.remove('rec');
  r.onerror = () => { btn && btn.classList.remove('rec'); toast(L('Could not hear you — check microphone permission', 'শুনতে পাইনি — মাইক্রোফোনের অনুমতি দেখুন')); };
  r.start();
}
const speakBtn = (id) => `<button class="chip" data-speak="${id}">🔊 ${t('listen')}</button><button class="chip" data-stop>⏹</button>`;
document.addEventListener('click', (e) => {
  const sp = e.target.closest('[data-speak]');
  if (sp) { const el = document.getElementById(sp.dataset.speak); if (el) speak(el.innerText); }
  if (e.target.closest('[data-stop]')) stopSpeak();
  const cp = e.target.closest('[data-copy]');
  if (cp) { const el = document.getElementById(cp.dataset.copy); navigator.clipboard.writeText(el.innerText).then(() => toast(t('copied'))); }
  if (e.target.closest('[data-print]')) { try { window.print(); } catch {} }
  const dl = e.target.closest('[data-dl]');
  if (dl) { const el = document.getElementById(dl.dataset.dl); download(dl.dataset.name || 'z-rights.txt', el.innerText); }
});
function download(name, text, type = 'text/plain') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); }

/* ======================= SHELL ======================= */
const NAV = [['home', 'nav_home'], ['assistant', 'nav_ai'], ['complaint', 'nav_complaint'], ['land', 'nav_land'], ['rights', 'nav_rights'], ['laws', 'nav_laws'], ['dashboard', 'nav_dash']];
function shell() {
  document.documentElement.lang = S.lang; document.body.classList.toggle('bn', S.lang === 'bn'); document.body.classList.toggle('artifact', ARTIFACT);
  $$('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
  $('#langBtn').textContent = S.lang === 'en' ? 'বাংলা' : 'English';
  $('#audioBtn').textContent = S.audio ? '🔊 ' + t('audio_on') : '🔈 ' + t('audio_off');
  $('#audioBtn').classList.toggle('on', S.audio);
  $('#disclaimer').textContent = t('disclaimer');
  const ab = $('#acctBtn'); if (ab) { ab.hidden = !SERVER(); ab.textContent = S.user ? '👤 ' + (S.user.name || S.user.phone) : '🔐 ' + L('Log in', 'লগইন'); ab.href = S.user ? '#account' : '#login'; }
  const r = route().page;
  $('#mainnav').innerHTML = NAV.map(([id, k]) => `<a href="#${id}" class="${r === id ? 'active' : ''}">${t(k)}</a>`).join('');
}
$('#langBtn').onclick = () => { S.lang = S.lang === 'en' ? 'bn' : 'en'; ls.set('zr_lang', S.lang); stopSpeak(); render(); };
$('#audioBtn').onclick = () => { S.audio = !S.audio; ls.set('zr_audio', S.audio ? '1' : '0'); if (!S.audio) stopSpeak(); shell(); toast(S.audio ? t('audio_on') : t('audio_off')); };
$('#exitBtn').onclick = () => {
  stopSpeak(); try { sessionStorage.clear(); } catch {}
  if (ARTIFACT) { document.body.innerHTML = '<div style="font:18px system-ui;padding:40px;color:#333"><h2>Weather</h2><p>Dhaka · 27°C · Clear</p></div>'; location.hash = ''; return; }
  window.location.replace('https://www.google.com/search?q=weather');
};
$('#menuBtn').onclick = () => $('#mainnav').classList.toggle('open');

function route() { const h = location.hash.slice(1) || 'home'; if (h.startsWith('right-')) return { page: 'rights', arg: h.slice(6) }; return { page: h, arg: null }; }
const PAGES = {};
function render() {
  shell(); $('#mainnav').classList.remove('open');
  const { page, arg } = route();
  const fn = PAGES[page] || PAGES.home;
  $('#app').innerHTML = fn.html(arg);
  fn.bind && fn.bind(arg);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', render);
function tabsHTML(key, list) { const cur = S.tabs[key] || list[0][0]; return `<div class="tabs">${list.map(([id, label]) => `<button data-tab="${key}:${id}" class="${cur === id ? 'active' : ''}">${label}</button>`).join('')}</div>`; }
document.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { const [k, v] = b.dataset.tab.split(':'); S.tabs[k] = v; render(); } });
/* lawyer approval badge (from server, or baked-in file for the phone version) */
const APPROVALS = () => S.kbReviews || window.ZKB_APPROVALS || {};
function approvalBadge(id) {
  const a = APPROVALS()[id]; if (!a) return `<span class="badge b-amber">🧑‍⚖️ ${L('Not yet reviewed by a lawyer', 'এখনো আইনজীবী পর্যালোচনা করেননি')}</span>`;
  const who = `${a.lawyerName ? L('Adv. ', 'অ্যাড. ') + esc(a.lawyerName) : ''}${a.enrolNo ? ` (${L('Bar enrol.', 'বার সনদ')} ${esc(a.enrolNo)})` : ''}`;
  return a.status === 'approved' ? `<span class="badge b-green" title="${esc(a.note || '')}">🧑‍⚖️ ✓ ${L('Reviewed by', 'পর্যালোচনা করেছেন')} ${who} · ${N(String(a.at).slice(0, 10))}</span>`
    : `<span class="badge b-red" title="${esc(a.note || '')}">🧑‍⚖️ ⚠ ${L('Lawyer flagged for correction', 'আইনজীবী সংশোধনের জন্য চিহ্নিত করেছেন')}${a.note ? ': ' + esc(a.note) : ''}</span>`;
}
const lawHTML = (l) => `<div class="law ${l.status === 'judgment' ? 'review' : ''}"><b>${esc(l.act)}</b> — ${esc(l.sec)} <span class="badge ${l.status === 'verified' ? 'b-green' : 'b-blue'}">${l.status === 'verified' ? '✓ ' + L('Verified on bdlaws', 'bdlaws-এ যাচাইকৃত') + (l.checked ? ' ' + N(l.checked) : '') : L('Supreme Court judgment', 'সুপ্রিম কোর্টের রায়')}</span>${l.amended ? ` <span class="badge b-amber">${esc(l.amended)}</span>` : ''} ${l.id ? approvalBadge('law:' + l.id) : ''}<br>${esc(l.text || T(l))} ${l.url ? `<a href="${l.url}" target="_blank" rel="noopener">↗ ${L('official text', 'সরকারি পাঠ')}</a>` : ''}</div>`;
const list = (arr, cls = 'clean') => `<ul class="${cls}">${(arr || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
const contactsHTML = (tags) => KB.CONTACTS.filter((c) => !tags || c.tags.some((x) => tags.includes(x))).map((c) => `<a class="chip danger" href="tel:${c.num}">📞 ${N(c.num)} — ${esc(T(c))}</a>`).join(' ');
const emergencyBanner = (tags = ['all', 'women', 'child']) => `<div class="alert red"><b>🚨 ${t('emergency_detect')}</b><div class="row" style="margin-top:8px">${contactsHTML(tags)}</div></div>`;
function trackTopic(id) { const s = store.get('zr_searched', {}); s[id] = (s[id] || 0) + 1; store.set('zr_searched', s); }

/* ======================= HOME ======================= */
PAGES.home = {
  html: () => {
    const pill = [['complaint', '📮', 'nav_complaint', 'p_complaint'], ['land', '🌾', 'nav_land', 'p_land'], ['rights', '🛡️', 'nav_rights', 'p_rights'], ['laws', '📜', 'nav_laws', 'p_laws']];
    const feats = [['assistant', '🤖', 'nav_ai'], ['mycomplaints', '🗂️', 'f_my'], ['emergency', '🚨', 'f_emergency'], ['lawyers', '👩‍⚖️', 'f_lawyer'], ['docgen', '📝', 'f_docgen'], ['quiz', '❓', 'f_quiz'], ['notifications', '🔔', 'f_notif'], ['awareness', '🧭', 'f_aware'], ['dashboard', '📊', 'nav_dash'], ['settings', '♿', 'f_a11y'], ['sms', '📟', 'f_sms'], ['privacy', '🔏', 'f_privacy']];
    return `
    <section class="hero">
      <span class="badge" style="background:rgba(255,255,255,.18)">${t('ai_mode')}: ${esc(S.ai === 'offline' ? t('offline') : S.ai)}</span>
      <h1>${t('hero_title')}</h1><p>${t('hero_sub')}</p>
      <form class="askbox" id="homeAsk"><input id="homeQ" placeholder="${esc(t('ask_placeholder'))}" /><button type="button" class="btn sec mic" id="homeMic">🎤</button><button class="btn">${t('ask_btn')}</button></form>
    </section>
    <h2 style="margin-top:26px">${t('pillars')}</h2>
    <div class="grid g4">${pill.map(([h, i, k, d]) => `<a class="card pillar" href="#${h}"><div class="ico">${i}</div><h3>${t(k)}</h3><p class="muted">${t(d)}</p></a>`).join('')}</div>
    <h2 style="margin-top:26px">${t('tools')}</h2>
    <div class="grid g3">${feats.map(([h, i, k]) => `<a class="card feature" href="#${h}"><span class="ico">${i}</span><b>${t(k)}</b></a>`).join('')}</div>
    <h2 style="margin-top:26px">${t('alerts')}</h2>
    <div class="grid g3">${KB.LEGISLATION.alerts.map((a) => `<div class="card"><span class="badge b-blue">${a.topic}</span><p>${esc(T(a))}</p><small class="muted">${t('verified_on')}: ${N(a.verified)}</small></div>`).join('')}</div>`;
  },
  bind: () => {
    $('#homeAsk').onsubmit = (e) => { e.preventDefault(); const q = $('#homeQ').value.trim(); if (q) { ss.set('zr_pending', q); location.hash = 'assistant'; } };
    $('#homeMic').onclick = (e) => listen((txt) => ($('#homeQ').value = txt), e.currentTarget);
  }
};

/* ======================= AI LEGAL ASSISTANT ======================= */
function md(s) { // tiny safe markdown
  let h = esc(s);
  h = h.replace(/^### (.*)$/gm, '<h4>$1</h4>').replace(/^## (.*)$/gm, '<h4>$1</h4>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(https?:\/\/[^\s)<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
    .replace(/^\s*[-*] (.*)$/gm, '<li>$1</li>').replace(/^\s*\d+[.)] (.*)$/gm, '<li class="n">$1</li>');
  h = h.replace(/(<li>[\s\S]*?<\/li>)(?!\s*<li>)/g, '<ul class="clean">$1</ul>').replace(/\n{2,}/g, '<br>').replace(/\n/g, ' ');
  return h;
}
const confBadge = (c) => `<span class="badge ${c === 'strong' ? 'b-green' : c === 'partial' ? 'b-amber' : 'b-red'}">${t('conf')}: ${t('conf_' + (c || 'uncertain'))}</span>`;
function answerHTML(a) {
  let h = '';
  if (a.emergency) h += emergencyBanner();
  if (a.kind === 'clarify') {
    h += `<p>${esc(a.summary)}</p><div id="clar-${a._id}">${a.questions.map((q) => `<div class="qcard" data-q="${q.id}"><b>${esc(q.q)}</b><div class="opts">${q.options.map((o) => `<button data-v="${o.v}">${esc(o.t)}</button>`).join('')}</div></div>`).join('')}</div><button class="btn" data-plan="${a._id}">${t('build_plan')}</button>`;
    return h;
  }
  if (a.title) h += `<h3>${esc(a.title)}</h3>`;
  if (a.confidence) h += confBadge(a.confidence) + ' ';
  if (a.kind === 'llm') {
    if (a.reviewed) h += `<span class="badge b-green">🧑‍⚖️ ${L('Reviewed by a verified lawyer', 'যাচাইকৃত আইনজীবী কর্তৃক পর্যালোচিত')}</span>`;
    else h += `<span class="badge b-amber">🧑‍⚖️ ${L('AI answer — awaiting lawyer review', 'এআই উত্তর — আইনজীবীর পর্যালোচনার অপেক্ষায়')}</span>`;
    if (a.unverified && a.unverified.length) h += `<div class="alert red">⚠️ ${L('This answer mentions sections that are NOT in the verified knowledge base. Do not rely on them:', 'এই উত্তরে এমন ধারা আছে যা যাচাইকৃত জ্ঞানভান্ডারে নেই। এগুলোর উপর নির্ভর করবেন না:')}${list(a.unverified)}</div>`;
    return h + `<div>${md(a.text)}</div>`;
  }
  if (a.summary) h += `<h4>${t('sum')}</h4><p>${esc(a.summary)}</p>`;
  if (a.conditions) h += `<h4>${t('conditions')}</h4>${list(a.conditions)}`;
  if (a.laws && a.laws.length) h += `<h4>${t('laws_rel')}</h4>${a.laws.map(lawHTML).join('')}`;
  if (a.steps && a.steps.length) h += `<h4>${t('plan')}</h4><ol class="steps">${a.steps.map((s) => `<li>${typeof s === 'string' ? esc(s) : `<b>${esc(s.t)}</b><br>${esc(s.d)}`}</li>`).join('')}</ol>`;
  if (a.checklist && a.checklist.length) h += `<h4>${t('checklist')}</h4>${list(a.checklist)}`;
  if (a.authority && a.authority.length) h += `<h4>${t('authority')}</h4>${list(a.authority)}`;
  if (a.lawyerNote) h += `<h4>${t('lawyer_q')}</h4><div class="alert amber">${esc(a.lawyerNote)}</div>`;
  if (a.disclaimer) h += `<p class="muted"><i>${esc(a.disclaimer)}</i></p>`;
  return h;
}
let msgSeq = 0;
function addMsg(role, html, raw) {
  const id = 'm' + (++msgSeq);
  const box = $('#msgs'); if (!box) return id;
  const tools = role === 'bot' ? `<div class="tools">${speakBtn(id + 'b')}<button class="chip" data-copy="${id}b">📋 ${t('copy')}</button>${raw && raw.category ? `<a class="chip" href="#complaint" data-mkcomplaint="${id}">📮 ${t('make_complaint')}</a>` : ''}</div>` : '';
  box.insertAdjacentHTML('beforeend', `<div class="msg ${role}" id="${id}"><div id="${id}b">${html}</div>${tools}</div>`);
  box.scrollTop = box.scrollHeight;
  if (raw) { S.lastRaw = S.lastRaw || {}; S.lastRaw[id] = raw; }
  if (role === 'bot' && S.audio) speak($('#' + id + 'b').innerText);
  return id;
}
async function ask(q) {
  addMsg('user', esc(q));
  const thinking = addMsg('bot', `<i class="muted">${t('thinking')}</i>`);
  const local = E.answer(q, S.lang);
  if (local.category) trackTopic(local.category.id);
  let a = local;
  if (local.kind !== 'clarify' && S.ai !== 'offline') {
    try {
      const r = await api('/api/chat', { method: 'POST', body: { message: q, lang: S.lang, history: S.history } });
      if (!r.offline) a = { kind: 'llm', text: r.text, confidence: r.confidence, emergency: r.emergency || local.emergency, category: local.category, reviewed: r.reviewed, unverified: r.unverifiedCitations };
    } catch (e) { /* fall back to offline */ }
  }
  $('#' + thinking).remove();
  a._id = 'c' + msgSeq; a._q = q;
  S.history.push({ role: 'user', content: q }, { role: 'assistant', content: a.text || a.summary || '' });
  addMsg('bot', answerHTML(a), a);
}
document.addEventListener('click', (e) => {
  const opt = e.target.closest('.qcard .opts button');
  if (opt) { $$('button', opt.parentElement).forEach((b) => b.classList.remove('sel')); opt.classList.add('sel'); }
  const pb = e.target.closest('[data-plan]');
  if (pb) {
    const box = document.getElementById('clar-' + pb.dataset.plan); const ans = {};
    $$('.qcard', box).forEach((q) => { const s = $('.sel', q); ans[q.dataset.q] = s ? s.dataset.v : 'no'; });
    const plan = E.landPlan(ans, S.lang);
    if ($('#msgs')) addMsg('bot', answerHTML(plan), plan); else { $('#planOut').innerHTML = `<div class="card" id="planCard">${answerHTML(plan)}<div class="tools">${speakBtn('planCard')}</div></div>`; }
  }
  const mk = e.target.closest('[data-mkcomplaint]');
  if (mk) { const raw = S.lastRaw && S.lastRaw[mk.dataset.mkcomplaint]; if (raw) { ss.set('zr_prefill', JSON.stringify({ category: raw.category.id, description: raw._q || '' })); S.tabs.complaint = 'submit'; } }
});
PAGES.assistant = {
  html: () => `<div class="card chat">
    <div class="row"><div><h2>🤖 ${t('ai_title')}</h2><p class="muted">${t('ai_sub')} · ${t('ai_mode')}: <b>${esc(S.ai === 'offline' ? t('offline') : S.ai)}</b></p></div></div>
    <div class="sugs">${[1, 2, 3, 4, 5].map((i) => `<button data-sug="${i}">${esc(t('sug' + i))}</button>`).join('')}</div>
    <div class="msgs" id="msgs"></div>
    <form class="composer" id="chatForm"><textarea id="chatIn" placeholder="${esc(t('ask_placeholder'))}"></textarea><button type="button" class="btn sec mic" id="chatMic" title="${t('speak_btn')}">🎤</button><button class="btn">${t('ask_btn')}</button></form>
  </div>`,
  bind: () => {
    msgSeq = 0;
    if (ARTIFACT) addMsg('bot', esc(L('📱 Phone version: answers come from the built-in verified legal engine. Voice input, photo OCR and the full AI model are available when you run the project on a computer.', '📱 ফোন সংস্করণ: উত্তর আসে অন্তর্নির্মিত যাচাইকৃত আইনি ইঞ্জিন থেকে। ভয়েস ইনপুট, ছবি থেকে লেখা পড়া (ওসিআর) ও পূর্ণ এআই মডেল কম্পিউটারে প্রজেক্ট চালালে পাওয়া যাবে।')));
    addMsg('bot', esc(L('Hello! Describe your problem in English or Bangla. I will identify the legal issue, cite the law with its source, show how confident the answer is, and build an action plan.', 'আসসালামু আলাইকুম! বাংলা বা ইংরেজিতে আপনার সমস্যা লিখুন বা বলুন। আমি আইনি বিষয়টি শনাক্ত করব, সূত্রসহ আইন উল্লেখ করব, উত্তরের নির্ভরযোগ্যতা দেখাব এবং কর্মপরিকল্পনা তৈরি করব।')));
    $('#chatForm').onsubmit = (e) => { e.preventDefault(); const q = $('#chatIn').value.trim(); if (!q) return; $('#chatIn').value = ''; ask(q); };
    $('#chatIn').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#chatForm').requestSubmit(); } };
    $('#chatMic').onclick = (e) => listen((txt) => { $('#chatIn').value = txt; $('#chatForm').requestSubmit(); }, e.currentTarget);
    $$('[data-sug]').forEach((b) => (b.onclick = () => ask(t('sug' + b.dataset.sug))));
    const p = ss.get('zr_pending'); if (p) { ss.del('zr_pending'); ask(p); }
  }
};

/* ======================= COMPLAINT BOX ======================= */
const STATUSES = ['draft', 'submitted', 'sent', 'progress', 'resolved'];
const newRef = () => `ZR-${new Date().getFullYear()}-${Math.random().toString(16).slice(2, 8).toUpperCase()}`;
PAGES.complaint = {
  html: () => {
    const tab = S.tabs.complaint || 'cats';
    let body = '';
    if (tab === 'cats') body = `<div class="grid g2">${KB.CATEGORIES.map((c) => `<div class="card"><h3>${c.icon} ${esc(T(c.name))}</h3><b>${t('authority')}:</b>${list(T(c.authority).slice(0, 3))}<b>${t('laws_rel')}:</b>${c.laws.slice(0, 2).map((l) => lawHTML({ ...l, text: T(l) })).join('')}<button class="btn sm" data-report="${c.id}">📮 ${t('tab_submit')}</button></div>`).join('')}</div>`;
    if (tab === 'submit') body = complaintForm();
    if (tab === 'track') body = myComplaintsHTML();
    return `<h1>📮 ${t('c_title')}</h1><p class="muted">${t('c_sub')}</p><div class="alert blue">ℹ️ ${t('ref_note')}</div>${tabsHTML('complaint', [['cats', t('tab_cats')], ['submit', t('tab_submit')], ['track', t('tab_track')]])}${body}`;
  },
  bind: () => { $$('[data-report]').forEach((b) => (b.onclick = () => { ss.set('zr_prefill', JSON.stringify({ category: b.dataset.report })); S.tabs.complaint = 'submit'; render(); })); bindComplaintForm(); bindMyComplaints(); }
};
function complaintForm() {
  const pre = JSON.parse(ss.get('zr_prefill') || '{}');
  return `<form id="cForm" class="card">
    <div class="grid g2">
      <div><label>${t('c_category')}</label><select name="category">${KB.CATEGORIES.map((c) => `<option value="${c.id}" ${pre.category === c.id ? 'selected' : ''}>${c.icon} ${esc(T(c.name))}</option>`).join('')}</select></div>
      <div><label>${t('c_date')}</label><input type="date" name="date" required max="${new Date().toISOString().slice(0, 10)}"></div>
      <div><label>${t('c_district')}</label><select name="district">${DISTRICTS.map((d) => `<option>${d}</option>`).join('')}</select></div>
      <div><label>${t('c_location')}</label><input name="location" required></div>
    </div>
    <label>${t('c_desc')} <button type="button" class="chip mic" id="descMic">🎤 ${t('speak_btn')}</button></label><textarea name="description" required>${esc(pre.description || '')}</textarea>
    <label>${t('c_evidence')}</label><input type="file" name="evidence" multiple accept="image/*,.pdf,.doc,.docx,.txt">
    <label>${t('c_witness')}</label><input name="witness">
    <div class="grid g3">
      <div><label>${t('c_danger')}</label><select name="danger"><option value="no">${t('no')}</option><option value="yes">${t('yes')}</option></select></div>
      <div><label>${t('c_lang')}</label><select name="lang"><option value="bn" ${S.lang === 'bn' ? 'selected' : ''}>বাংলা</option><option value="en" ${S.lang === 'en' ? 'selected' : ''}>English</option></select></div>
    </div>
    <div class="grid g3"><div><label>${t('c_name')}</label><input name="name"></div><div><label>${t('c_phone')}</label><input name="phone" inputmode="tel"></div><div><label>${t('c_address')}</label><input name="address"></div></div>
    <div class="alert green" style="margin-top:14px"><b>🔐 ${t('safety_mode')}</b>
      <label class="inline"><input type="checkbox" name="private"> ${t('s_private')}</label>
      <label class="inline"><input type="checkbox" name="anonymous"> ${t('s_anon')}</label>
      <label class="inline"><input type="checkbox" name="consent"> ${t('c_consent')}</label>
      <small class="muted">${L('Z-Rights never publishes complaints or accusations. Unverified complaints are never shown publicly.', 'Z-Rights কখনো অভিযোগ বা দোষারোপ প্রকাশ করে না। যাচাইবিহীন অভিযোগ কখনো প্রকাশ্যে দেখানো হয় না।')}</small>
    </div>
    <button class="btn" style="margin-top:12px">🤖 ${t('c_submit')}</button>
  </form><div id="cResult"></div>`;
}
const fileToB64 = (f) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); });
function bindComplaintForm() {
  const f = $('#cForm'); if (!f) return;
  ss.del('zr_prefill');
  $('#descMic').onclick = (e) => listen((txt) => (f.description.value += (f.description.value ? ' ' : '') + txt), e.currentTarget);
  f.danger.onchange = () => { if (f.danger.value === 'yes') $('#cResult').innerHTML = emergencyBanner(); };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f).entries());
    d.private = !!f.private.checked; d.anonymous = !!f.anonymous.checked; d.consent = !!f.consent.checked;
    const files = [...f.evidence.files];
    const toServer = d.consent && !d.private && SERVER();
    if (files.length && toServer && !(await confirmBox(t('c_warn_share')))) return;
    d.evidenceNames = files.map((x) => x.name);
    const cat = KB.CATEGORIES.find((c) => c.id === d.category);
    const detected = E.classify(d.description).top;
    const lang = d.lang;
    let rec = { ref: `ZR-${new Date().getFullYear()}-${Math.random().toString(16).slice(2, 8).toUpperCase()}`, category: d.category, district: d.district, date: d.date, location: d.location, description: d.description, witness: d.witness, danger: d.danger, lang, private: d.private, anonymous: d.anonymous, consent: d.consent, evidenceNames: d.evidenceNames, name: d.anonymous ? '' : d.name, phone: d.anonymous ? '' : d.phone, status: 'submitted', submittedAt: new Date().toISOString(), reminder: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10), onServer: false, access: [{ who: L('you (this device)', 'আপনি (এই ডিভাইস)'), at: new Date().toISOString(), action: 'created' }] };
    let accessCode = null, integrations = [];
    if (toServer) {
      try {
        const evidence = []; for (const x of files.slice(0, 10)) if (x.size < 8e6) evidence.push({ name: x.name, size: x.size, type: x.type, data: await fileToB64(x) });
        const r = await api('/api/complaints', { method: 'POST', body: { ...d, address: d.address, evidence } });
        rec = { ...rec, ref: r.ref, onServer: true, access: r.access }; accessCode = r.accessCode; integrations = r.integrations || [];
        if (accessCode) rec.accessCode = accessCode; // stored only on this device so you can open it later
      } catch (err) { toast(L('Server not reachable — saved on this device only', 'সার্ভারে পৌঁছানো যায়নি — শুধু এই ডিভাইসে সংরক্ষিত')); }
    }
    rec.draft = E.draftComplaint({ ...d, ref: rec.ref }, lang);
    const all = store.get('zr_complaints', []); all.unshift(rec); store.set('zr_complaints', all);
    trackTopic(d.category);
    const steps = [L('Review and edit the draft below; sign it.', 'নিচের খসড়া দেখে সংশোধন ও স্বাক্ষর করুন।'), L(`Submit it to: ${T(cat.authority)[0]}. Keep a received copy with stamp/date.`, `জমা দিন: ${T(cat.authority)[0]}। সিল/তারিখসহ প্রাপ্তি কপি রাখুন।`), L('When you get an official GD/FIR/GRS number, add it in "My Complaints".', 'সরকারি জিডি/এজাহার/জিআরএস নম্বর পেলে "আমার অভিযোগ"-এ যোগ করুন।'), L(`Follow up on ${rec.reminder} if there is no progress.`, `অগ্রগতি না থাকলে ${N(rec.reminder)} তারিখে ফলো-আপ করুন।`), L('Free legal aid: 16699.', 'বিনামূল্যে আইনগত সহায়তা: ১৬৬৯৯।')];
    $('#cResult').innerHTML = `<div class="card" style="margin-top:16px" id="aiHelp">
      ${d.danger === 'yes' || (cat.emergencyProne && E.isEmergency(d.description)) ? emergencyBanner() : ''}
      <h2>🤖 ${t('ai_help')}</h2>
      <p><b>${t('ref')}:</b> <span class="badge b-blue">${rec.ref}</span> — <small>${t('ref_note')}</small></p>
      ${accessCode ? `<div class="alert amber"><b>🔑 ${L('Your secret access code', 'আপনার গোপন অ্যাক্সেস কোড')}: <span style="font-size:1.2em;letter-spacing:1px">${esc(accessCode)}</span></b><br>${L('You submitted without logging in. Save this code — it is the only way to open or manage this complaint. Z-Rights cannot recover it.', 'আপনি লগইন ছাড়া জমা দিয়েছেন। কোডটি সংরক্ষণ করুন — এটি ছাড়া অভিযোগটি খোলা বা পরিচালনা করা যাবে না। Z-Rights এটি পুনরুদ্ধার করতে পারে না।')}</div>` : ''}
      <p><b>${t('identified')}:</b> ${cat.icon} ${esc(T(cat.name))} ${detected && detected.id !== cat.id ? `<span class="badge b-amber">${L('AI suggests it may also fit', 'এআই মনে করে এটি এই বিভাগেও পড়তে পারে')}: ${esc(T(detected.name))}</span>` : ''}</p>
      <h4>${t('authority')}</h4>${list(T(cat.authority))}
      <h4>${t('laws_rel')}</h4>${cat.laws.map((l) => lawHTML({ ...l, text: T(l) })).join('')}
      <h4>${t('checklist')}</h4>${list(T(cat.evidence))}
      <h4>${t('next_steps')}</h4><ol class="steps">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      <h4>${t('draft')} (${lang === 'bn' ? 'বাংলা' : 'English'})</h4><pre class="draft" id="draftTxt">${esc(rec.draft)}</pre>
      <div class="tools row">${speakBtn('draftTxt')}<button class="chip" data-copy="draftTxt">📋 ${t('copy')}</button><button class="chip" data-dl="draftTxt" data-name="${rec.ref}.txt">⬇ ${t('download')}</button><button class="chip printbtn" data-print>🖨 ${t('print')}</button><a class="chip" href="#mycomplaints">🗂️ ${t('f_my')}</a></div>
      ${rec.onServer ? `<h4>🏛️ ${L('Send to a government office', 'সরকারি দপ্তরে পাঠান')}</h4><p class="muted">${L('Nothing is shared until you press a button and confirm. Offices without a live connection get a signed submission package you take to them.', 'আপনি বোতাম চেপে নিশ্চিত না করা পর্যন্ত কিছুই শেয়ার হবে না। যেসব দপ্তরের সাথে সরাসরি সংযোগ নেই, তাদের জন্য স্বাক্ষরিত জমা-প্যাকেজ তৈরি হবে।')}</p><div class="row">${integrations.map((i) => `<button class="btn sec sm" data-share="${rec.ref}" data-conn="${i.id}">${esc(T(i.name))} · ${i.mode === 'api' ? L('send online', 'অনলাইনে পাঠান') : L('prepare package', 'প্যাকেজ তৈরি')}</button>`).join('')}</div><div id="shareOut"></div>` : ''}
      <p class="muted">${rec.onServer ? '🔐 ' + L('Stored encrypted on the Z-Rights server with your consent. Only you (and offices you choose to share with) can open it; every view is logged.', 'আপনার সম্মতিতে Z-Rights সার্ভারে এনক্রিপ্ট করে সংরক্ষিত। শুধু আপনি (ও আপনার বেছে নেওয়া দপ্তর) খুলতে পারবেন; প্রতিটি দেখা লগ হয়।') : '🔒 ' + L('Stored privately on this device only.', 'শুধু এই ডিভাইসে ব্যক্তিগতভাবে সংরক্ষিত।')}</p>
    </div>`;
    $('#cResult').scrollIntoView({ behavior: 'smooth' });
  };
}
async function shareComplaint(ref, conn, outEl) {
  const c = store.get('zr_complaints', []).find((x) => x.ref === ref) || {};
  if (!(await confirmBox(L(`Share this complaint (and its evidence list) with ${conn.toUpperCase()}? Only share with offices you trust.`, `এই অভিযোগ (ও প্রমাণের তালিকা) ${conn.toUpperCase()}-এর সাথে শেয়ার করবেন? শুধু বিশ্বস্ত দপ্তরের সাথে শেয়ার করুন।`)))) return;
  try {
    const r = await api(`/api/complaints/${ref}/share`, { method: 'POST', body: { connector: conn, confirm: true }, headers: c.accessCode ? { 'X-ZR-Code': c.accessCode } : {} });
    const pkgId = 'pkg-' + ref + conn;
    outEl.innerHTML = r.mode === 'api' ? `<div class="alert green">✅ ${L('Sent online.', 'অনলাইনে পাঠানো হয়েছে।')} ${r.officialRef ? L('Official reference: ', 'সরকারি রেফারেন্স: ') + esc(r.officialRef) : ''}</div>`
      : `<div class="alert blue"><b>📦 ${L('Submission package ready', 'জমা-প্যাকেজ প্রস্তুত')}</b><br>${esc(T(r.instructions))}<br><small>SHA-256: ${esc(r.packageSha256)}</small><pre class="draft" id="${pkgId}" style="max-height:200px;overflow:auto">${esc(JSON.stringify(r.pkg, null, 2))}</pre><button class="chip" data-copy="${pkgId}">📋 ${t('copy')}</button></div>`;
  } catch (err) { toast(err.message); }
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-share]'); if (b) shareComplaint(b.dataset.share, b.dataset.conn, b.closest('.card').querySelector('#shareOut') || b.parentElement.nextElementSibling); });
function myComplaintsHTML() {
  const all = store.get('zr_complaints', []);
  const server = S.serverComplaints || [];
  const merged = [...server.filter((s) => !all.find((l) => l.ref === s.ref)).map((s) => ({ ...s, onServer: true, fromAccount: true })), ...all];
  S.merged = merged;
  if (!merged.length) return `<div class="card">${t('no_complaints')} <a href="#complaint" data-tab="complaint:submit">${t('tab_submit')}</a></div>`;
  return `<div class="alert blue">ℹ️ ${t('ref_note')}</div>` + merged.map((c, i) => {
    const cat = KB.CATEGORIES.find((x) => x.id === c.category) || KB.CATEGORIES[0];
    const off = c.official || (c.officialRef ? { ref: c.officialRef, verified: false } : null);
    return `<div class="card" style="margin-bottom:12px"><div class="row"><h3>${cat.icon} ${esc(T(cat.name))}</h3><span class="spacer"></span><span class="badge b-blue">${esc(c.ref)}</span>${c.onServer ? '<span class="badge b-green">🔐 ' + L('encrypted on server', 'সার্ভারে এনক্রিপ্টেড') + '</span>' : '<span class="badge b-green">🔒 ' + L('this device only', 'শুধু এই ডিভাইসে') + '</span>'}${c.anonymous ? '<span class="badge b-green">anonymous</span>' : ''}</div>
      <div class="grid g3">
        <div><b>${t('submitted')}:</b> ${N(String(c.submittedAt).slice(0, 10))}<br><b>${t('c_district')}:</b> ${esc(c.district)}</div>
        <div><b>${t('status')}:</b><select data-status="${i}">${STATUSES.map((s) => `<option value="${s}" ${c.status === s ? 'selected' : ''}>${t('st_' + s)}</option>`).join('')}</select></div>
        <div><b>${t('official')}:</b> ${off ? `<span class="badge ${off.verified ? 'b-green' : 'b-amber'}">${esc(off.ref)}</span> <small class="muted">${off.verified ? L('✓ verified by the office', '✓ দপ্তর কর্তৃক যাচাইকৃত') : L('self-reported — keep the official receipt', 'নিজে দেওয়া — সরকারি রসিদ রাখুন')}</small>` : `<span class="badge b-amber">${t('not_verified')}</span>`}<div class="row"><input placeholder="${esc(t('add_official'))}" data-offin="${i}"><button class="btn sm" data-off="${i}">✓</button></div></div>
      </div>
      <p><b>⏰ ${t('reminder')}:</b> ${N(c.reminder || '')} <button class="chip" data-ics="${i}">📅 ${L('Add to calendar', 'ক্যালেন্ডারে যোগ')}</button> ${c.draft ? `<button class="chip" data-showdraft="${i}">📄 ${t('draft')}</button>` : ''} <button class="chip" data-hist="${i}">👁 ${t('access_hist')}</button> <button class="chip" data-del="${i}">🗑</button></p>
      ${c.onServer ? `<div class="row">${INTEGRATIONS(c.category).map((x) => `<button class="chip" data-share="${esc(c.ref)}" data-conn="${x.id}">🏛️ ${esc(T(x.name))}</button>`).join('')}</div><div></div>` : ''}
      <div id="cx-${i}"></div></div>`;
  }).join('');
}
const INTEGRATIONS = (cat) => ((S.status && S.status.integrations) || []).filter((x) => x.categories.includes(cat));
function bindMyComplaints() {
  if (!$('[data-status]') && !$('#app .card')) return;
  const all = store.get('zr_complaints', []); const merged = S.merged || all;
  const save = (c) => { const i = all.findIndex((x) => x.ref === c.ref); if (i >= 0) { all[i] = c; store.set('zr_complaints', all); } };
  const hdr = (c) => (c.accessCode ? { 'X-ZR-Code': c.accessCode } : {});
  const patch = (c, b) => c.onServer && api('/api/complaints/' + c.ref, { method: 'PATCH', body: b, headers: hdr(c) }).catch(() => {});
  $$('[data-status]').forEach((s) => (s.onchange = () => { const c = merged[s.dataset.status]; c.status = s.value; (c.access = c.access || []).push({ who: 'you', at: new Date().toISOString(), action: 'status → ' + s.value }); save(c); patch(c, { status: s.value }); toast(t('saved')); }));
  $$('[data-off]').forEach((b) => (b.onclick = () => { const c = merged[b.dataset.off]; const v = $(`[data-offin="${b.dataset.off}"]`).value.trim(); if (!v) return; c.official = { ref: v, verified: false }; save(c); patch(c, { officialRef: v }); render(); }));
  $$('[data-del]').forEach((b) => (b.onclick = async () => { const c = merged[b.dataset.del]; if (!(await confirmBox(L('Delete this complaint permanently (this device and server)?', 'অভিযোগটি স্থায়ীভাবে মুছবেন (এই ডিভাইস ও সার্ভার)?')))) return; if (c.onServer) await api('/api/complaints/' + c.ref, { method: 'DELETE', headers: hdr(c) }).catch(() => {}); store.set('zr_complaints', all.filter((x) => x.ref !== c.ref)); S.serverComplaints = (S.serverComplaints || []).filter((x) => x.ref !== c.ref); render(); }));
  $$('[data-showdraft]').forEach((b) => (b.onclick = () => { const i = b.dataset.showdraft; $('#cx-' + i).innerHTML = `<pre class="draft" id="dr-${i}">${esc(merged[i].draft || '')}</pre><div class="row">${speakBtn('dr-' + i)}<button class="chip" data-copy="dr-${i}">📋</button></div>`; }));
  $$('[data-hist]').forEach((b) => (b.onclick = async () => {
    const i = b.dataset.hist; const c = merged[i]; let acc = c.access || [];
    if (c.onServer) { try { const r = await api('/api/complaints/' + c.ref, { headers: hdr(c) }); acc = r.access || acc; } catch {} }
    $('#cx-' + i).innerHTML = `<div class="timeline">${acc.map((a) => `<div><b>${esc(a.who)}</b> — ${esc(a.action)} <small class="muted">${new Date(a.at).toLocaleString()}</small></div>`).join('')}</div>`;
  }));
  $$('[data-ics]').forEach((b) => (b.onclick = () => { const c = merged[b.dataset.ics]; const d = String(c.reminder || '').replace(/-/g, ''); download(c.ref + '-reminder.ics', `BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nUID:${c.ref}@zrights\nDTSTART;VALUE=DATE:${d}\nSUMMARY:Z-Rights follow-up ${c.ref}\nDESCRIPTION:Follow up on your complaint. Z-Rights ref is not an official GD/FIR number.\nEND:VEVENT\nEND:VCALENDAR`, 'text/calendar'); }));
}
PAGES.mycomplaints = {
  html: () => `<h1>🗂️ ${t('f_my')}</h1>${S.user ? '' : (SERVER() ? `<div class="alert blue">${L('Log in to see complaints saved to your account on any device.', 'যেকোনো ডিভাইস থেকে অ্যাকাউন্টে সংরক্ষিত অভিযোগ দেখতে লগইন করুন।')} <a href="#login">${L('Log in', 'লগইন')}</a></div>` : '')}<div id="myList">${myComplaintsHTML()}</div>`,
  bind: async () => { bindMyComplaints(); if (S.user) { try { S.serverComplaints = await api('/api/complaints/mine'); $('#myList').innerHTML = myComplaintsHTML(); bindMyComplaints(); } catch {} } }
};

/* ======================= LAND LAW ======================= */
let tesseractLoading = null;
function loadTesseract() { if (window.Tesseract) return Promise.resolve(); if (!tesseractLoading) tesseractLoading = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'; s.onload = res; s.onerror = () => rej(new Error('OCR library could not load (internet needed)')); document.head.appendChild(s); }); return tesseractLoading; }
async function fileToText(file, statusEl) {
  if (document.body.classList.contains('lite') && /image/.test(file.type)) { toast(L('Data saver is on — OCR is disabled. Paste the text instead.', 'ডেটা সাশ্রয় চালু — ওসিআর বন্ধ। লেখা পেস্ট করুন।')); return ''; }
  if (/text|json/.test(file.type) || /\.txt$/i.test(file.name)) return file.text();
  if (/image/.test(file.type)) {
    statusEl && (statusEl.textContent = t('ocr_loading'));
    await loadTesseract();
    const { data } = await Tesseract.recognize(file, 'ben+eng', { logger: (m) => statusEl && m.progress && (statusEl.textContent = `${t('ocr_loading')} ${Math.round(m.progress * 100)}%`) });
    statusEl && (statusEl.textContent = ''); return data.text;
  }
  toast(L('For PDF/Word, upload a photo/screenshot of the page or paste the text.', 'PDF/Word-এর জন্য পাতার ছবি/স্ক্রিনশট দিন বা লেখা পেস্ট করুন।'));
  return '';
}
PAGES.land = {
  html: () => {
    const tab = S.tabs.land || 'dispute';
    const tabs = tabsHTML('land', [['dispute', '⚖️ ' + t('lt_dispute')], ['explain', '📄 ' + t('lt_explain')], ['compare', '🔍 ' + t('lt_compare')], ['inherit', '🧮 ' + t('lt_inherit')], ['mutation', '🔁 ' + t('lt_mutation')], ['tax', '💳 ' + t('lt_tax')], ['check', '✅ ' + t('lt_check')]]);
    let b = '';
    if (tab === 'tax') b = `<div class="card" id="taxCard"><h2>💳 ${t('lt_tax')}</h2><ol class="steps">${T(KB.LAND.ldtax).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>${KB.LAND.ldtax.laws.map((l) => lawHTML({ ...l, text: T(l) })).join('')}<div class="row"><a class="btn" href="https://ldtax.gov.bd/" target="_blank" rel="noopener">ldtax.gov.bd ↗</a><a class="btn sec" href="tel:16122">📞 ${N(16122)}</a>${speakBtn('taxCard')}</div></div>`;
    if (tab === 'mutation') b = `<div class="card" id="mutCard"><h2>🔁 ${t('lt_mutation')}</h2><ol class="steps">${T(KB.LAND.mutation).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>${KB.LAND.mutation.laws.map((l) => lawHTML({ ...l, text: T(l) })).join('')}<div class="row"><a class="btn" href="https://mutation.land.gov.bd/" target="_blank" rel="noopener">mutation.land.gov.bd ↗</a>${speakBtn('mutCard')}</div></div>`;
    if (tab === 'check') b = `<div class="grid g2"><div class="card" id="chk"><h2>✅ ${t('lt_check')}</h2>${T(KB.LAND.checklist).map((x, i) => `<label class="inline"><input type="checkbox"> ${esc(x)}</label>`).join('')}<div class="row">${speakBtn('chk')}</div></div><div class="card"><h2>⚠️ ${t('scam_title')}</h2>${list(T(KB.LAND.scam))}<a class="btn sec" href="#awareness">${t('aw_land')} →</a></div></div>`;
    if (tab === 'dispute') b = `<div class="card"><h2>⚖️ ${t('lt_dispute')}</h2><p class="muted">${L('Answer these questions — the action plan adapts to your situation.', 'প্রশ্নগুলোর উত্তর দিন — কর্মপরিকল্পনা আপনার অবস্থা অনুযায়ী বদলাবে।')}</p><div id="clar-land">${E.LAND_QUESTIONS.map((q) => `<div class="qcard" data-q="${q.id}"><b>${esc(T(q.q))}</b><div class="opts">${q.options.map((o) => `<button data-v="${o.v}">${esc(T(o.t))}</button>`).join('')}</div></div>`).join('')}</div><button class="btn" data-plan="land">${t('build_plan')}</button> <a class="btn sec" href="#assistant">🤖 ${t('nav_ai')}</a></div><div id="planOut" style="margin-top:14px"></div>`;
    if (tab === 'explain') b = `<div class="card"><h2>📄 ${t('lt_explain')}</h2><label>${t('upload_doc')}</label><input type="file" id="exFile" accept="image/*,.txt"><label>${t('paste_text')}</label><textarea id="exText"></textarea><div class="row"><button class="btn" id="exBtn">${t('ocr_run')}</button><button class="btn sec" id="exDemo">${L('Load demo deed', 'ডেমো দলিল লোড')}</button><span id="exStatus" class="muted"></span></div></div><div id="exOut"></div>`;
    if (tab === 'compare') b = `<div class="card"><h2>🔍 ${t('lt_compare')}</h2><div class="grid g2">${[0, 1].map((i) => `<div><label>${L('Document', 'কাগজ')} ${N(i + 1)}</label><input type="file" data-cf="${i}" accept="image/*,.txt"><textarea data-ct="${i}" placeholder="${esc(t('paste_text'))}"></textarea></div>`).join('')}</div><div class="row" style="margin-top:8px"><button class="btn" id="cmpBtn">${t('compare_btn')}</button><button class="btn sec" id="cmpDemo">🎬 ${t('demo_docs')}</button><span id="cmpStatus" class="muted"></span></div></div><div id="cmpOut"></div>`;
    if (tab === 'inherit') b = inheritForm();
    return `<h1>🌾 ${t('l_title')}</h1><div class="alert amber">⚠️ ${t('l_sub')}</div>${tabs}${b}`;
  },
  bind: () => {
    const tab = S.tabs.land || 'dispute';
    if (tab === 'explain') {
      $('#exDemo').onclick = () => ($('#exText').value = E.DEMO_DOCS[0].text);
      $('#exFile').onchange = async (e) => { const f = e.target.files[0]; if (f) $('#exText').value = await fileToText(f, $('#exStatus')).catch((x) => (toast(x.message), '')); };
      $('#exBtn').onclick = async () => {
        const text = $('#exText').value.trim(); if (!text) return;
        const r = E.explainDoc(text, S.lang);
        let html = `<div class="card" id="exCard" style="margin-top:14px"><div class="alert red">⚠️ ${esc(r.warning)}</div><h3>${t('doc_type')}: ${esc(r.type)}</h3>
          <h4>${t('extracted')}</h4>${r.fields.length ? `<table>${r.fields.map((f) => `<tr><th>${esc(f.label)}</th><td>${esc(f.value)}</td></tr>`).join('')}</table>` : `<p class="muted">${L('No standard fields detected.', 'প্রচলিত তথ্য পাওয়া যায়নি।')}</p>`}
          ${r.dates.length ? `<p><b>${L('Dates found', 'প্রাপ্ত তারিখ')}:</b> ${r.dates.map(esc).join(', ')}</p>` : ''}
          ${r.terms.length ? `<h4>${t('terms')}</h4>${list(r.terms)}` : ''}${r.laws.length ? `<h4>${t('laws_rel')}</h4>${r.laws.map((l) => lawHTML({ ...l, text: T(l) })).join('')}` : ''}
          <h4>${t('ask_lawyer')}</h4>${list(r.questions)}<div id="exAI"></div><div class="row">${speakBtn('exCard')}</div></div>`;
        $('#exOut').innerHTML = html;
        if (S.ai !== 'offline') { $('#exAI').innerHTML = `<p class="muted">${t('thinking')}</p>`; try { const j = await fetch('/api/analyze-doc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang: S.lang }) }).then((x) => x.json()); $('#exAI').innerHTML = j.text ? `<h4>🤖 ${L('AI explanation', 'এআই ব্যাখ্যা')}</h4><div>${md(j.text)}</div>` : ''; } catch { $('#exAI').innerHTML = ''; } }
      };
    }
    if (tab === 'compare') {
      $$('[data-cf]').forEach((inp) => (inp.onchange = async (e) => { const f = e.target.files[0]; if (f) $(`[data-ct="${inp.dataset.cf}"]`).value = await fileToText(f, $('#cmpStatus')).catch((x) => (toast(x.message), '')); }));
      $('#cmpDemo').onclick = () => E.DEMO_DOCS.forEach((d, i) => ($(`[data-ct="${i}"]`).value = d.text));
      $('#cmpBtn').onclick = () => {
        const docs = [0, 1].map((i) => ({ text: $(`[data-ct="${i}"]`).value }));
        if (docs.some((d) => !d.text.trim())) return toast(L('Add both documents', 'দুটি কাগজই দিন'));
        const r = E.compareDocs(docs, S.lang);
        $('#cmpOut').innerHTML = `<div class="card" style="margin-top:14px" id="cmpCard"><table><tr><th>${t('field')}</th><th>${L('Document', 'কাগজ')} ১/1</th><th>${L('Document', 'কাগজ')} ২/2</th><th></th></tr>${r.rows.map((x) => `<tr class="${x.status}"><td><b>${esc(x.field)}</b></td>${x.values.map((v) => `<td>${esc(v || '—')}</td>`).join('')}<td>${x.status === 'match' ? '✅' : x.status === 'mismatch' ? '❌' : x.status === 'minor' ? '⚠️' : '❔'}</td></tr>`).join('')}</table>
          <h4>${t('flags')}</h4>${r.flags.length ? `<div class="alert red">${list(r.flags)}</div>` : `<div class="alert green">${t('no_flags')}</div>`}<p class="muted">${esc(r.note)}</p><div class="row">${speakBtn('cmpCard')}</div></div>`;
      };
    }
    if (tab === 'inherit') bindInherit();
  }
};
function inheritForm() {
  const num = (n, k) => `<div><label>${t(k)}</label><input type="number" min="0" value="0" name="${n}"></div>`;
  const chk = (n, k) => `<label class="inline"><input type="checkbox" name="${n}"> ${t(k)}</label>`;
  return `<form class="card" id="inhForm"><h2>🧮 ${t('lt_inherit')}</h2>
    <div class="grid g3"><div><label>${t('i_law')}</label><select name="law"><option value="muslim">${t('i_muslim')}</option><option value="hindu">${t('i_hindu')}</option><option value="christian">${t('i_christian')}</option></select></div>
    <div><label>${t('i_sex')}</label><select name="deceasedSex"><option value="male">${t('male')}</option><option value="female">${t('female')}</option></select></div>
    <div><label>${t('i_estate')}</label><input type="number" name="estate" value="100" min="0" step="any"></div></div>
    <div class="grid g4">${num('wives', 'i_wives')}${num('sons', 'i_sons')}${num('daughters', 'i_daughters')}${num('brothers', 'i_brothers')}${num('sisters', 'i_sisters')}${num('predeceasedSons', 'i_pds')}${num('predeceasedDaughters', 'i_pdd')}</div>
    <div class="row" style="margin-top:8px">${chk('husband', 'i_husband')}${chk('father', 'i_father')}${chk('mother', 'i_mother')}</div>
    <button class="btn" style="margin-top:10px">${t('calc')}</button></form><div id="inhOut"></div>`;
}
function bindInherit() {
  const f = $('#inhForm');
  f.onsubmit = (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f).entries()); d.husband = f.husband.checked; d.father = f.father.checked; d.mother = f.mother.checked;
    const r = E.inheritance(d, S.lang);
    $('#inhOut').innerHTML = `<div class="card" style="margin-top:14px" id="inhCard">${r.rows.length ? `<table><tr><th>${t('heir')}</th><th>${t('share')}</th><th>${t('percent')}</th><th>${t('amount')}</th><th>${t('each')}</th></tr>${r.rows.map((x) => `<tr><td>${esc(x.heir)}</td><td>${N(x.fraction)}</td><td>${N(x.percent)}%</td><td>${x.amount !== null ? N(x.amount) : '—'}</td><td>${x.each !== null ? N(x.each) : '—'}</td></tr>`).join('')}</table>` : ''}<div class="alert amber">${list(r.notes)}</div><div class="row">${speakBtn('inhCard')}</div></div>`;
  };
}

/* ======================= CITIZEN RIGHTS ======================= */
PAGES.rights = {
  html: (id) => {
    if (id) {
      const r = KB.RIGHTS.find((x) => x.id === id); if (!r) return '';
      trackTopic(r.related || r.id);
      return `<a href="#rights" class="chip">${t('back')}</a><div class="card" id="rightCard" style="margin-top:12px">
        <div class="row"><h1>${r.icon} ${esc(T(r.title))}</h1><span class="spacer"></span>${speakBtn('rightCard')}</div>
        <div class="alert blue">✓ ${L('Laws verified on bdlaws.minlaw.gov.bd', 'আইন bdlaws.minlaw.gov.bd-তে যাচাইকৃত')} · ${N(KB.LAST_VERIFIED)}<br>${approvalBadge('right:' + r.id)}</div>
        <h3>${t('r_what')}</h3><p>${esc(T(r.what))}</p>
        <div class="grid g2"><div class="alert green"><b>${t('r_bn')}</b><p>${esc(r.what.bn)}</p></div><div class="alert blue"><b>${t('r_en')}</b><p>${esc(r.what.en)}</p></div></div>
        <h3>${t('r_law')}</h3>${r.laws.map((l) => lawHTML({ ...l, text: T(l) })).join('')}
        ${r.lawful ? `<h3>${t('conditions')}</h3>${list(T(r.lawful))}` : ''}
        <h3>${t('r_examples')}</h3>${list(T(r.examples))}
        <h3>${t('r_todo')}</h3><ol class="steps">${T(r.todo).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
        <div class="grid g2"><div><h3>${t('r_auth')}</h3>${list(T(r.authority))}</div><div><h3>${t('r_docs')}</h3>${list(T(r.docs))}</div></div>
        <h3>${t('r_source')}</h3><p>${[...new Set(r.laws.map((l) => l.url))].map((u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`).join('<br>')}</p>
        <div class="row">${r.related ? `<button class="btn" data-report-r="${r.related}">📮 ${t('r_related')}</button>` : ''}<a class="btn sec" href="#emergency">🚨 ${t('f_emergency')}</a><a class="btn sec" href="#lawyers">👩‍⚖️ ${t('f_lawyer')}</a></div></div>`;
    }
    const groups = [['criminal', 'g_criminal'], ['land', 'g_land'], ['digital', 'g_digital'], ['public', 'g_public'], ['civil', 'g_civil']];
    return `<h1>🛡️ ${t('r_title')}</h1><p class="muted">${t('r_sub')}</p>${groups.map(([g, k]) => `<h2>${t(k)}</h2><div class="grid g3">${KB.RIGHTS.filter((r) => r.group === g).map((r) => `<a class="card pillar" href="#right-${r.id}"><div class="ico">${r.icon}</div><h3>${esc(T(r.title))}</h3><p class="muted">${esc(T(r.what)).slice(0, 110)}…</p></a>`).join('')}</div>`).join('')}`;
  },
  bind: () => $$('[data-report-r]').forEach((b) => (b.onclick = () => { ss.set('zr_prefill', JSON.stringify({ category: b.dataset.reportR })); S.tabs.complaint = 'submit'; location.hash = 'complaint'; }))
};

/* ======================= NEW LAWS & GAZETTE ======================= */
PAGES.laws = {
  html: () => {
    const LG = KB.LEGISLATION; const tab = S.tabs.laws || 'amend';
    let b = '';
    const src = (u) => `<a href="${u}" target="_blank" rel="noopener">${L('Official source (bdlaws)', 'সরকারি সূত্র (bdlaws)')} ↗</a>`;
    if (tab === 'new') b = `<div class="grid g2">${LG.newLaws.map((x) => `<div class="card"><span class="badge b-green">${esc(x.no)}</span> <span class="badge b-blue">${esc(x.topic)}</span><h3>${esc(T(x.title))}</h3><p>${esc(T(x.note))}</p><small><b>${t('g_date')}:</b> ${N(x.date)} · ${t('verified_on')}: ${N(KB.LAST_VERIFIED)}</small><br>${src(x.source)}</div>`).join('')}</div>`;
    if (tab === 'amend') {
      const i = +(S.amendSel || 0); const a = LG.amendments[i];
      const affected = [...KB.CATEGORIES.filter((c) => c.id === a.topic || (a.topic === 'rights' && c.id === 'police')), ...KB.RIGHTS.filter((r) => r.related === a.topic || r.group === a.topic || (a.topic === 'rights' && r.group === 'criminal'))];
      b = `<div class="card"><label>${t('select_law')}</label><select id="amendSel">${LG.amendments.map((x, j) => `<option value="${j}" ${j === i ? 'selected' : ''}>${esc(T(x.law))}</option>`).join('')}</select>
        <div class="versions" style="margin-top:14px"><div class="card old"><b>${t('prev_ver')}</b><p>${esc(T(a.prev))}</p></div><div class="card new"><b>${t('new_ver')}</b><p>${esc(T(a.next))}</p></div></div>
        <div class="card" style="margin-top:12px" id="amAI"><b>🤖 ${t('ai_explain')}</b><p>${esc(T(a.ai))}</p><small class="muted">${t('verified_on')}: ${N(a.verified)} · ${src(a.source)}</small><div class="row">${speakBtn('amAI')}</div></div>
        <div class="card" style="margin-top:12px"><b>📡 ${t('impact_title')}</b><p class="muted">${t('impact_affects')}:</p><div class="row">${affected.length ? affected.map((x) => `<a class="chip" href="${x.title ? '#right-' + x.id : '#complaint'}">${esc(T(x.title || x.name))}</a>`).join('') : '—'}</div><button class="btn sm" style="margin-top:8px" data-follow-topic="${a.topic}">🔔 ${t('follow')}: ${a.topic}</button></div></div>`;
    }
    if (tab === 'gazette') b = `<div class="card" id="gzBox"><p class="muted">${t('loading')}</p></div>`;
    if (tab === 'proposed') b = `<div class="card"><span class="badge b-red">${t('proposed_label')}</span><p>${L('Z-Rights only lists bills taken from the Parliament website, each clearly labelled as not yet law. No bills have been added yet.', 'Z-Rights শুধু সংসদের ওয়েবসাইট থেকে নেওয়া বিল দেখায়, প্রতিটি স্পষ্টভাবে "এখনো আইন নয়" চিহ্নিত। এখনো কোনো বিল যোগ করা হয়নি।')}</p><a class="btn sec" href="${KB.SRC.parliament}" target="_blank" rel="noopener">parliament.gov.bd ↗</a> <a class="btn sec" href="${KB.SRC.lpad}" target="_blank" rel="noopener">legislativediv.gov.bd ↗</a></div>
      <h3 style="margin-top:14px">${L('Lapsed / not in force', 'কার্যকারিতা লোপ / বলবৎ নয়')}</h3>${LG.lapsed.map((x) => `<div class="card"><span class="badge b-amber">${L('NOT IN FORCE', 'বলবৎ নয়')}</span><h3>${esc(T(x.title))}</h3><p>${esc(T(x.note))}</p>${src(x.source)}</div>`).join('')}`;
    if (tab === 'alerts') b = `<div class="grid g3">${LG.alerts.map((a) => `<div class="card"><span class="badge b-blue">${a.topic}</span><p>${esc(T(a))}</p><small class="muted">${t('verified_on')}: ${N(a.verified)}</small></div>`).join('')}</div>`;
    return `<h1>📜 ${t('n_title')}</h1><p class="muted">${t('n_sub')}</p>${tabsHTML('laws', [['amend', t('nt_amend')], ['new', t('nt_new')], ['gazette', t('nt_gazette')], ['proposed', t('nt_proposed')], ['alerts', t('nt_alerts')]])}${b}`;
  },
  bind: async () => {
    const s = $('#amendSel'); if (s) s.onchange = () => { S.amendSel = s.value; render(); };
    $$('[data-follow-topic]').forEach((b) => (b.onclick = () => { const f = store.get('zr_follow', []); if (!f.includes(b.dataset.followTopic)) f.push(b.dataset.followTopic); store.set('zr_follow', f); toast(t('following')); }));
    const gz = $('#gzBox');
    if (gz) {
      let rows = []; try { rows = await api('/api/gazettes'); } catch {}
      gz.innerHTML = rows.length ? `<table class="stack"><tr><th>${t('g_date')}</th><th>${t('g_no')}</th><th>${t('g_ministry')}</th><th>${t('g_subject')}</th><th>${t('g_pdf')}</th></tr>${rows.map((g) => `<tr><td>${esc(g.date)}</td><td>${esc(g.no)}</td><td>${esc(g.ministry)}</td><td>${esc(S.lang === 'bn' && g.subjectBn ? g.subjectBn : g.subject)}</td><td><a href="${esc(g.pdf)}" target="_blank" rel="noopener">PDF ↗</a></td></tr>`).join('')}</table><p class="muted">${L('Entries are added by a Z-Rights administrator from the official Gazette; each links to the official PDF.', 'প্রতিটি এন্ট্রি Z-Rights প্রশাসক সরকারি গেজেট থেকে যোগ করেন; প্রতিটিতে সরকারি পিডিএফ লিংক আছে।')}</p>`
        : `<p>${L('No gazette entries have been added yet. Official gazettes are published by the Bangladesh Government Press.', 'এখনো কোনো গেজেট এন্ট্রি যোগ হয়নি। সরকারি গেজেট বাংলাদেশ সরকারি মুদ্রণালয় প্রকাশ করে।')}</p><a class="btn sec" href="${KB.SRC.gazette}" target="_blank" rel="noopener">dpp.gov.bd ↗</a>`;
    }
  }
};

/* ======================= DASHBOARD (real data only) ======================= */
const bars = (obj, labeler = (k) => k) => { const e = Object.entries(obj); if (!e.length) return `<p class="muted">${L('Not enough data yet.', 'এখনো যথেষ্ট তথ্য নেই।')}</p>`; const max = Math.max(1, ...e.map((x) => x[1])); return e.sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="bar"><span>${esc(labeler(k))}</span><div class="track"><div class="fill" style="width:${(v / max) * 100}%"></div></div><b>${N(v)}</b></div>`).join(''); };
PAGES.dashboard = {
  html: () => `<h1>📊 ${t('d_title')}</h1><div class="alert blue">${L('Only real data is shown: complaints submitted through Z-Rights (aggregated; any group smaller than 5 is hidden to protect privacy) and official statistics imported by an administrator with their source. No sample numbers.', 'শুধু বাস্তব তথ্য দেখানো হয়: Z-Rights-এ জমা হওয়া অভিযোগ (সমষ্টিগত; গোপনীয়তা রক্ষায় ৫-এর কম কোনো দল লুকানো) এবং প্রশাসক কর্তৃক সূত্রসহ আমদানিকৃত সরকারি পরিসংখ্যান। কোনো নমুনা সংখ্যা নেই।')}</div><div id="dash">${t('loading')}</div>`,
  bind: async () => {
    let st = null; try { st = await api('/api/stats'); } catch {}
    const local = store.get('zr_complaints', []);
    const catName = (id) => { const c = KB.CATEGORIES.find((x) => x.id === id); return c ? T(c.name) : id; };
    const searched = store.get('zr_searched', {});
    const localCats = local.reduce((a, c) => ((a[c.category] = (a[c.category] || 0) + 1), a), {});
    $('#dash').innerHTML = `<div class="grid g4">
        <div class="card"><div class="muted">${t('d_total')}</div><div class="stat">${st ? N(st.total) : '—'}</div><small class="muted">${st ? L('on the Z-Rights server', 'Z-Rights সার্ভারে') : L('server not connected', 'সার্ভার সংযুক্ত নয়')}</small></div>
        <div class="card"><div class="muted">${L('Verified official references', 'যাচাইকৃত সরকারি রেফারেন্স')}</div><div class="stat">${st ? N(st.verifiedOfficial) : '—'}</div></div>
        <div class="card"><div class="muted">${L('Avg. resolution (verified)', 'গড় নিষ্পত্তি (যাচাইকৃত)')}</div><div class="stat">${st && st.avgResolutionDays !== null ? N(st.avgResolutionDays) + L(' d', ' দিন') : '—'}</div></div>
        <div class="card"><div class="muted">${L('Verified provisions', 'যাচাইকৃত বিধান')}</div><div class="stat">${N(Object.keys(KB.LAW).length)}</div><small class="muted">${t('verified_on')} ${N(KB.LAST_VERIFIED)}</small></div></div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><h3>${t('d_bycat')}</h3>${st ? bars(st.byCategory, catName) : bars(localCats, catName)}</div>
        <div class="card"><h3>${L('Complaints by district', 'জেলাভিত্তিক অভিযোগ')}</h3>${st ? bars(st.byDistrict) : '—'}</div>
        <div class="card"><h3>${L('Monthly trend', 'মাসিক প্রবণতা')}</h3>${st ? bars(st.byMonth) : '—'}</div>
        <div class="card"><h3>${t('d_resolution')}</h3>${st ? bars(Object.fromEntries(Object.entries(st.byStatus).map(([k, v]) => [t('st_' + k), v]))) : '—'}</div>
        <div class="card"><h3>${t('d_searched')} <small class="muted">(${L('this device', 'এই ডিভাইস')})</small></h3>${bars(searched, catName)}</div>
        <div class="card"><h3>🧑‍⚖️ ${L('AI answers reviewed by lawyers', 'আইনজীবী কর্তৃক পর্যালোচিত এআই উত্তর')}</h3>${st ? bars({ [L('Pending', 'অপেক্ষমাণ')]: st.reviews.pending, [L('Approved', 'অনুমোদিত')]: st.reviews.approved, [L('Corrected', 'সংশোধিত')]: st.reviews.corrected, [L('Rejected', 'বাতিল')]: st.reviews.rejected }) : '—'}</div>
        ${st && st.officialStats.length ? st.officialStats.map((o) => `<div class="card"><h3>${esc(o.title)}</h3>${bars(Object.fromEntries(o.rows.map((r) => [r.label, r.value])))}<small class="muted">${L('Source', 'সূত্র')}: <a href="${esc(o.source)}" target="_blank" rel="noopener">${esc(o.source)}</a> · ${esc(o.date)}</small></div>`).join('') : ''}
        <div class="card"><h3>${t('d_gazette')}</h3>${list(KB.LEGISLATION.newLaws.slice(0, 6).map((x) => `${x.no} — ${T(x.title)}`))}<a href="#laws">${t('nav_laws')} →</a></div>
      </div>`;
  }
};

/* ======================= EMERGENCY / LAWYERS / DOCGEN / QUIZ / NOTIF / AWARENESS ======================= */
PAGES.emergency = {
  html: () => `<h1>🚨 ${t('e_title')}</h1><p class="muted">${t('e_sub')}</p><div class="grid g2">${KB.CONTACTS.map((c) => `<a class="card contact" href="tel:${c.num}"><span class="num">${N(c.num)}</span><span>${esc(T(c))}</span></a>`).join('')}</div>
    <div class="grid g2" style="margin-top:16px"><div class="card" id="pres"><h2>🧾 ${t('e_preserve')}</h2>${list(t('e_preserve_list'))}<div class="row">${speakBtn('pres')}</div></div>
    <div class="card"><h2>🏠 ${t('aw_dv')}</h2>${list([L('One-Stop Crisis Centres at government medical college hospitals give medical, police and legal support in one place.', 'সরকারি মেডিকেল কলেজ হাসপাতালের ওয়ান-স্টপ ক্রাইসিস সেন্টারে এক জায়গায় চিকিৎসা, পুলিশ ও আইনি সহায়তা পাওয়া যায়।'), L('Call 109 (free) for women & children facing violence.', 'সহিংসতার শিকার নারী ও শিশুরা ১০৯-এ (বিনামূল্যে) ফোন করুন।'), L('Use "Quick exit" (top right) if someone may see your screen.', 'কেউ স্ক্রিন দেখে ফেলতে পারলে উপরের "দ্রুত বের হোন" বোতাম ব্যবহার করুন।'), L('Keep a bag with ID, money, phone charger and important papers ready.', 'পরিচয়পত্র, টাকা, চার্জার ও জরুরি কাগজসহ একটি ব্যাগ প্রস্তুত রাখুন।')])}</div></div>`
};
PAGES.lawyers = {
  html: () => `<h1>👩‍⚖️ ${t('lw_title')}</h1><div class="alert blue">${L('Only real organisations and lawyers whose Bar Council enrolment was verified by an administrator are listed.', 'শুধু বাস্তব প্রতিষ্ঠান এবং প্রশাসক কর্তৃক বার কাউন্সিল সনদ যাচাইকৃত আইনজীবীদের তালিকা।')} ${SERVER() ? `<a href="#account">${L('Are you a lawyer? Apply to be listed', 'আপনি কি আইনজীবী? তালিকাভুক্তির আবেদন করুন')}</a>` : ''}</div>${reviewersHTML()}<input id="lwQ" placeholder="${esc(t('lw_search'))}"><div class="grid g2" id="lwList" style="margin-top:12px"></div>`,
  bind: async () => {
    let verified = []; try { verified = await api('/api/lawyers'); } catch {}
    const items = [...KB.LAWYERS.map((x) => ({ ...x, label: T(x.name) })), ...verified.map((v) => ({ label: `Adv. ${v.name} — ${v.spec}`, area: v.area, type: 'private', contact: '—', enrol: v.enrolNo, real: true }))];
    const draw = () => { const q = $('#lwQ').value.toLowerCase(); $('#lwList').innerHTML = items.filter((x) => (x.label + x.area + x.type).toLowerCase().includes(q)).map((x) => `<div class="card"><h3>${esc(x.label)}</h3><span class="badge ${x.type === 'free' ? 'b-green' : x.type === 'ngo' ? 'b-blue' : 'b-amber'}">${t(x.type === 'free' ? 'lw_free' : x.type === 'ngo' ? 'lw_ngo' : 'lw_private')}</span> ${x.enrol ? `<span class="badge b-green">✓ ${L('Enrolment verified', 'সনদ যাচাইকৃত')}: ${esc(x.enrol)}</span>` : ''}<p>📍 ${esc(x.area)} ${x.contact !== '—' ? `· 📞 ${N(x.contact)}` : ''}</p>${x.url ? `<a href="${x.url}" target="_blank" rel="noopener">${x.url}</a>` : ''}</div>`).join(''); };
    $('#lwQ').oninput = draw; draw();
  }
};
PAGES.docgen = {
  html: () => `<h1>📝 ${t('dg_title')}</h1><p class="muted">${t('dg_sub')}</p><form class="card" id="dgForm"><div class="grid g3">
    <div><label>${t('c_category')}</label><select name="category">${KB.CATEGORIES.map((c) => `<option value="${c.id}">${esc(T(c.name))}</option>`).join('')}</select></div>
    <div><label>${t('c_lang')}</label><select name="lang"><option value="bn" ${S.lang === 'bn' ? 'selected' : ''}>বাংলা</option><option value="en" ${S.lang === 'en' ? 'selected' : ''}>English</option></select></div>
    <div><label>${t('c_date')}</label><input type="date" name="date"></div><div><label>${t('c_name')}</label><input name="name"></div><div><label>${t('c_phone')}</label><input name="phone"></div><div><label>${t('c_address')}</label><input name="address"></div></div>
    <label>${t('c_location')}</label><input name="location"><label>${t('c_desc')}</label><textarea name="description"></textarea><label>${t('c_witness')}</label><input name="witness"><button class="btn" style="margin-top:10px">${t('generate')}</button></form><div id="dgOut"></div>`,
  bind: () => { $('#dgForm').onsubmit = (e) => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target).entries()); const cat = KB.CATEGORIES.find((c) => c.id === d.category); $('#dgOut').innerHTML = `<div class="card" style="margin-top:14px"><h3>${t('draft')}</h3><pre class="draft" id="dgTxt">${esc(E.draftComplaint(d, d.lang))}</pre><h3>${t('checklist')}</h3><div id="dgChk">${list(cat.evidence[d.lang])}</div><div class="row">${speakBtn('dgTxt')}<button class="chip" data-copy="dgTxt">📋 ${t('copy')}</button><button class="chip" data-dl="dgTxt" data-name="complaint-draft.txt">⬇ ${t('download')}</button><button class="chip printbtn" data-print>🖨 ${t('print')}</button></div></div>`; }; }
};
PAGES.quiz = {
  html: () => {
    const Q = KB.QUIZ, s = S.quiz;
    if (s.done) return `<h1>❓ ${t('q_title')}</h1><div class="card"><h2>${t('q_score')}: ${N(s.score)} / ${N(Q.length)}</h2><button class="btn" id="qAgain">${t('q_again')}</button></div>`;
    const q = Q[s.i];
    return `<h1>❓ ${t('q_title')}</h1><div class="card" id="qCard"><p class="muted">${N(s.i + 1)} / ${N(Q.length)}</p><h2>${esc(T(q.q))}</h2><div class="grid g2">${q.o.map((o, j) => `<button class="btn ${s.answered === null ? 'sec' : j === q.a ? '' : j === s.answered ? 'red' : 'sec'}" data-qa="${j}" ${s.answered !== null ? 'disabled' : ''}>${esc(typeof o === 'object' ? T(o) : N(o))}</button>`).join('')}</div>
      ${s.answered !== null ? `<div class="alert ${s.answered === q.a ? 'green' : 'red'}"><b>${s.answered === q.a ? t('correct') : t('wrong')}</b> ${esc(T(q.why))}</div><button class="btn" id="qNext">${t('q_next')}</button>` : ''}<div class="row">${speakBtn('qCard')}</div></div>`;
  },
  bind: () => {
    const s = S.quiz;
    $$('[data-qa]').forEach((b) => (b.onclick = () => { s.answered = +b.dataset.qa; if (s.answered === KB.QUIZ[s.i].a) s.score++; render(); }));
    const n = $('#qNext'); if (n) n.onclick = () => { s.answered = null; s.i++; if (s.i >= KB.QUIZ.length) s.done = true; render(); };
    const a = $('#qAgain'); if (a) a.onclick = () => { S.quiz = { i: 0, score: 0, done: false, answered: null }; render(); };
  }
};
PAGES.notifications = {
  html: () => {
    const f = store.get('zr_follow', []); const topics = [['land', '🌾'], ['cyber', '💻'], ['labour', '👷'], ['consumer', '🛒'], ['legal', '⚖️']];
    const alerts = KB.LEGISLATION.alerts.filter((a) => f.includes(a.topic));
    return `<h1>🔔 ${t('nf_title')}</h1><p class="muted">${t('nf_sub')}</p><div class="card"><div class="row">${topics.map(([tp, i]) => `<button class="chip ${f.includes(tp) ? 'on' : ''}" data-ft="${tp}">${i} ${tp} — ${f.includes(tp) ? t('following') : t('follow')}</button>`).join('')}</div><button class="btn sm" id="nfEnable" style="margin-top:10px">${t('nf_enable')}</button></div>
      <h2 style="margin-top:16px">${t('alerts')}</h2>${alerts.length ? alerts.map((a) => `<div class="card" style="margin-bottom:8px"><span class="badge b-blue">${a.topic}</span> ${esc(T(a))} <small class="muted">· ${t('verified_on')}: ${N(a.verified)}</small></div>`).join('') : `<p class="muted">${L('Follow a topic to see alerts.', 'সতর্কতা দেখতে একটি বিষয় অনুসরণ করুন।')}</p>`}`;
  },
  bind: () => {
    $$('[data-ft]').forEach((b) => (b.onclick = () => { let f = store.get('zr_follow', []); const tp = b.dataset.ft; f = f.includes(tp) ? f.filter((x) => x !== tp) : [...f, tp]; store.set('zr_follow', f); render(); }));
    $('#nfEnable').onclick = async () => {
      if (!('Notification' in window)) return toast('Not supported');
      if ((await Notification.requestPermission()) === 'granted') { const f = store.get('zr_follow', []); KB.LEGISLATION.alerts.filter((a) => f.includes(a.topic)).forEach((a) => new Notification('Z-Rights 360°', { body: T(a) })); }
    };
  }
};
PAGES.awareness = {
  html: () => {
    const sim = [
      L('Have you seen the ORIGINAL registered deed (not a photocopy)?', 'মূল রেজিস্ট্রিকৃত দলিল (ফটোকপি নয়) দেখেছেন?'),
      L('Does the seller\'s name in the latest khatian match their NID exactly?', 'সর্বশেষ খতিয়ানে বিক্রেতার নাম কি এনআইডির সাথে হুবহু মেলে?'),
      L('Is mutation (namjari) done in the seller\'s name, with DCR?', 'বিক্রেতার নামে নামজারি ও ডিসিআর আছে কি?'),
      L('Is land development tax paid up to this fiscal year?', 'চলতি অর্থবছর পর্যন্ত খাজনা পরিশোধিত কি?'),
      L('Did a non-encumbrance search at the Sub-Registry office show no other sale/mortgage?', 'সাব-রেজিস্ট্রি অফিসে তল্লাশিতে অন্য বিক্রি/বন্ধক পাওয়া যায়নি কি?'),
      L('Did you physically check the boundaries with the mouza map and talk to neighbours?', 'মৌজা ম্যাপ নিয়ে সরেজমিনে সীমানা দেখেছেন ও প্রতিবেশীদের সাথে কথা বলেছেন?'),
      L('Is there NO pressure to pay advance money quickly?', 'দ্রুত অগ্রিম টাকা দেওয়ার কোনো চাপ নেই তো?')
    ];
    return `<h1>🧭 ${t('aw_title')}</h1><p class="muted">${t('aw_sub')}</p>
      <div class="card" id="simCard"><h2>🌾 ${t('aw_land')}</h2><p class="muted">${L('Scenario: someone offers you 10 decimals of land at a very low price and wants Tk 2 lakh advance today. Before paying, check:', 'পরিস্থিতি: কেউ খুব কম দামে ১০ শতাংশ জমি বিক্রির প্রস্তাব দিয়ে আজই ২ লাখ টাকা অগ্রিম চায়। টাকা দেওয়ার আগে যাচাই করুন:')}</p>
      ${sim.map((q, i) => `<div class="qcard" data-sim="${i}"><b>${esc(q)}</b><div class="opts"><button data-v="y">${t('yes')}</button><button data-v="n">${t('no')}</button></div></div>`).join('')}<button class="btn" id="simBtn">${t('sim_result')}</button><div id="simOut"></div></div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><h3>🔑 ${t('aw_rent')}</h3>${list([L('Written agreement with rent, advance, duration and notice period', 'ভাড়া, অগ্রিম, মেয়াদ ও নোটিশের সময়সহ লিখিত চুক্তি'), L('Advance amount within legal limits — get a receipt', 'আইনি সীমার মধ্যে অগ্রিম — রসিদ নিন'), L('Rent receipt every month', 'প্রতি মাসে ভাড়ার রসিদ'), L('Note the condition of the flat with photos at move-in', 'ওঠার সময় ফ্ল্যাটের অবস্থার ছবি তুলে রাখুন')])}</div>
        <div class="card"><h3>💼 ${t('aw_job')}</h3>${list([L('No appointment letter or ID card', 'নিয়োগপত্র বা পরিচয়পত্র নেই'), L('Employer keeps your NID/passport', 'মালিক আপনার এনআইডি/পাসপোর্ট রেখে দেয়'), L('Asks for a "security deposit" to get the job', 'চাকরির জন্য "জামানত" চায়'), L('Wages in cash with no slip', 'স্লিপ ছাড়া নগদ মজুরি'), L('Overseas job offers without BMET registration', 'বিএমইটি নিবন্ধন ছাড়া বিদেশে চাকরির প্রস্তাব')])}</div>
        <div class="card"><h3>💸 ${t('aw_online')}</h3>${list([L('No real company asks for OTP/PIN', 'কোনো আসল প্রতিষ্ঠান ওটিপি/পিন চায় না'), L('"You won a prize — pay a fee" is a scam', '"পুরস্কার জিতেছেন — ফি দিন" মানেই প্রতারণা'), L('Check page age & reviews before advance payment', 'অগ্রিম দেওয়ার আগে পেজের বয়স ও রিভিউ দেখুন'), L('Prefer cash on delivery', 'ক্যাশ অন ডেলিভারি বেছে নিন')])}</div>
        <div class="card"><h3>🏠 ${t('aw_dv')}</h3>${list([L('Violence at home is a crime — you are not to blame', 'ঘরে সহিংসতা অপরাধ — আপনার দোষ নয়'), L('Call 109 or 999', '১০৯ বা ৯৯৯-এ ফোন করুন'), L('Protection order is available under the Domestic Violence Act 2010', 'পারিবারিক সহিংসতা আইন ২০১০ অনুযায়ী সুরক্ষা আদেশ পাওয়া যায়')])}<a class="btn sec" href="#emergency">🚨 ${t('f_emergency')}</a></div>
      </div>`;
  },
  bind: () => {
    $('#simBtn').onclick = () => {
      const ans = $$('[data-sim]').map((q) => { const s = $('.sel', q); return s ? s.dataset.v : 'n'; });
      const risk = ans.filter((a) => a === 'n').length;
      const lvl = risk === 0 ? ['green', L('Lower risk — still sign only after a lawyer checks the papers, and register the sale deed.', 'ঝুঁকি কম — তবুও আইনজীবী দিয়ে কাগজ যাচাই করে স্বাক্ষর করুন এবং দলিল রেজিস্ট্রি করুন।')] : risk <= 2 ? ['amber', L(`${risk} warning sign(s). Do not pay any advance until these are resolved.`, `${N(risk)}টি সতর্ক সংকেত। এগুলো সমাধানের আগে কোনো অগ্রিম দেবেন না।`)] : ['red', L(`HIGH RISK: ${risk} warning signs. This looks like a possible land scam. Do not pay. Call 16122 or consult legal aid (16699).`, `উচ্চ ঝুঁকি: ${N(risk)}টি সতর্ক সংকেত। এটি সম্ভাব্য জমি প্রতারণা। টাকা দেবেন না। ১৬১২২ বা আইনগত সহায়তা (১৬৬৯৯)-এ ফোন করুন।`)];
      $('#simOut').innerHTML = `<div class="alert ${lvl[0]}" style="margin-top:10px"><b>${lvl[1]}</b></div>`;
      if (S.audio) speak(lvl[1]);
    };
  }
};

