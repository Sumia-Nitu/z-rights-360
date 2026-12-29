/* =====================================================================
   Z-Rights 360° — Offline Legal Intelligence Engine
   Works without internet / API key. When an AI API key is configured in
   .env, server.js uses a large language model and passes it the same
   knowledge base, so citations stay grounded.
   ===================================================================== */
(function (root) {
  const KB = root.ZKB || (typeof require !== 'undefined' ? require('./kb.js') : null);
  const bnDigits = '০১২৩৪৫৬৭৮৯';
  const toEnDigits = (s) => String(s || '').replace(/[০-৯]/g, (d) => bnDigits.indexOf(d));
  const toBnDigits = (s) => String(s).replace(/\d/g, (d) => bnDigits[d]);
  const T = (o, lang) => (o && typeof o === 'object' && !Array.isArray(o) ? (o[lang] || o.en) : o);

  /* ---------- emergency detection ---------- */
  const EMERGENCY = ['kill me', 'will kill', 'going to kill', 'help me now', 'bleeding', 'beating me now', 'kidnap', 'locked me', 'fire', 'rape', 'suicide', 'kill myself', 'in danger', 'attack', 'weapon', 'knife', 'gun',
    'মেরে ফেলবে', 'মেরে ফেলার', 'বাঁচাও', 'রক্ত', 'এখন মারছে', 'অপহরণ', 'আটকে রেখেছে', 'আগুন', 'ধর্ষণ', 'আত্মহত্যা', 'বিপদে', 'হামলা', 'ছুরি', 'অস্ত্র'];
  function isEmergency(text) {
    const t = (text || '').toLowerCase();
    return EMERGENCY.some((k) => t.includes(k));
  }

  /* ---------- classifier ---------- */
  const RIGHT_KEYS = {
    arrest: ['arrest', 'detain', 'custody', 'remand', 'picked up', 'গ্রেফতার', 'গ্রেপ্তার', 'আটক', 'রিমান্ড', 'তুলে নিয়ে'],
    tenant: ['landlord', 'tenant', 'evict', 'rent', 'বাড়িওয়ালা', 'ভাড়াটিয়া', 'উচ্ছেদ', 'ভাড়া', 'বাসা ছাড়'],
    dv: ['husband beat', 'beats me', 'domestic violence', 'protection order', 'স্বামী মারে', 'পারিবারিক সহিংসতা', 'সুরক্ষা আদেশ'],
    consumer: ['expired', 'overcharg', 'consumer', 'মেয়াদোত্তীর্ণ', 'ভোক্তা', 'বেশি দাম'],
    data: ['personal data', 'my data', 'delete my data', 'privacy', 'ব্যক্তিগত তথ্য', 'উপাত্ত', 'গোপনীয়তা'],
    'land-possession': ['dispossessed', 'pushed off', 'evicted from my land', 'দখলচ্যুত', 'জমি থেকে উচ্ছেদ'],
    rti: ['right to information', 'rti', 'তথ্য অধিকার', 'তথ্য চাই'],
    'online-fraud': ['otp', 'scam', 'online fraud', 'fake page', 'ওটিপি', 'অনলাইন প্রতারণা'],
    'cyber-harass': ['blackmail', 'fake id', 'fake account', 'nude', 'edited photo', 'ব্ল্যাকমেইল', 'ফেক আইডি', 'ভুয়া আইডি'],
    wages: ['salary', 'wage', 'বেতন', 'মজুরি']
  };

  function classify(text) {
    const t = (text || '').toLowerCase();
    const scores = KB.CATEGORIES.map((c) => ({ cat: c, score: c.keywords.reduce((s, k) => s + (t.includes(k.toLowerCase()) ? (k.length > 5 ? 2 : 1) : 0), 0) }));
    scores.sort((a, b) => b.score - a.score);
    let right = null; let best = 0;
    for (const [id, keys] of Object.entries(RIGHT_KEYS)) {
      const s = keys.reduce((n, k) => n + (t.includes(k) ? 1 : 0), 0);
      if (s > best) { best = s; right = KB.RIGHTS.find((r) => r.id === id); }
    }
    return { top: scores[0].score > 0 ? scores[0].cat : null, score: scores[0].score, second: scores[1].score > 0 ? scores[1].cat : null, right, rightScore: best };
  }

  function isLandInheritance(text) {
    const t = (text || '').toLowerCase();
    const land = /(land|plot|property|জমি|ভূমি|সম্পত্তি)/.test(t);
    const inh = /(inherit|father'?s|uncle|brother|heir|ওয়ারিশ|উত্তরাধিকার|বাবার|চাচা|ভাই|পৈতৃক|মামা)/.test(t);
    const occ = /(occup|grab|took|captur|দখল|নিয়ে নিয়েছে|দিচ্ছে না)/.test(t);
    return land && (inh || occ);
  }

  /* ---------- retrieval (used for LLM context too) ---------- */
  function retrieve(text) {
    const c = classify(text);
    const cats = [c.top, c.second].filter(Boolean);
    const rights = c.right ? [c.right] : KB.RIGHTS.filter((r) => cats.some((x) => x.id === r.related)).slice(0, 2);
    const t = (text || '').toLowerCase();
    const terms = KB.LAND.terms.filter((x) => x.k.some((k) => t.includes(k.toLowerCase())));
    return { cats, rights, terms, classification: c };
  }

  /* ---------- main answer ---------- */
  function answer(text, lang = 'en') {
    const L = (en, bn) => (lang === 'bn' ? bn : en);
    const emergency = isEmergency(text);
    const r = retrieve(text);
    const c = r.classification;

    if (isLandInheritance(text)) {
      return {
        kind: 'clarify', flow: 'land', emergency,
        category: KB.CATEGORIES.find((x) => x.id === 'land'),
        summary: L('This looks like a possible inheritance and land-possession dispute. To build your action plan, please answer a few questions:', 'এটি সম্ভাব্য উত্তরাধিকার ও জমির দখল সংক্রান্ত বিরোধ বলে মনে হচ্ছে। আপনার কর্মপরিকল্পনা তৈরি করতে কয়েকটি প্রশ্নের উত্তর দিন:'),
        questions: LAND_QUESTIONS.map((q) => ({ id: q.id, q: T(q.q, lang), options: q.options.map((o) => ({ v: o.v, t: T(o.t, lang) })) }))
      };
    }

    const right = c.rightScore >= 1 && (c.rightScore >= 2 || c.score < 3 || (c.top && c.right.related === c.top.id)) ? c.right : null;
    const cat = c.top;

    if (!cat && !right) {
      return {
        kind: 'answer', emergency, confidence: 'uncertain',
        summary: L('I could not match your question to a verified topic in the Z-Rights knowledge base, so I will not guess a legal section. Please add details (what happened, where, who is involved), choose a category in the Complaint Box, or call free government legal aid at 16699.',
          'আপনার প্রশ্নটি Z-Rights-এর যাচাইকৃত জ্ঞানভান্ডারের কোনো বিষয়ের সাথে মেলাতে পারিনি, তাই অনুমান করে কোনো আইনের ধারা বলছি না। বিস্তারিত লিখুন (কী ঘটেছে, কোথায়, কে জড়িত), অভিযোগ বাক্সে একটি বিভাগ বেছে নিন, অথবা বিনামূল্যে সরকারি আইনগত সহায়তা ১৬৬৯৯ নম্বরে ফোন করুন।'),
        laws: [], steps: [], checklist: [], authority: [], lawyer: true
      };
    }

    const src = right || cat;
    const laws = (right ? right.laws : cat.laws);
    const verifiedCount = laws.filter((l) => l.status === 'verified' || l.status === 'judgment').length;
    const confidence = verifiedCount === laws.length && (c.score >= 2 || c.rightScore >= 2) ? 'strong' : verifiedCount > 0 ? 'partial' : 'uncertain';
    const title = right ? T(right.title, lang) : T(cat.name, lang);
    return {
      kind: 'answer', emergency, confidence, category: cat || KB.CATEGORIES.find((x) => x.id === right.related), right,
      title,
      summary: right ? T(right.what, lang) : L(`This appears to be about: ${title}. Below are possibly relevant laws, the authority to approach, and next steps.`, `এটি সম্ভবত এই বিষয়ে: ${title}। নিচে প্রাসঙ্গিক হতে পারে এমন আইন, যোগাযোগের কর্তৃপক্ষ ও পরবর্তী পদক্ষেপ দেওয়া হলো।`),
      conditions: right && right.lawful ? T(right.lawful, lang) : null,
      laws: laws.map((l) => ({ ...l, text: T(l, lang) })),
      steps: right ? T(right.todo, lang) : genericSteps(cat, lang),
      checklist: right ? T(right.docs, lang) : T(cat.evidence, lang),
      authority: right ? T(right.authority, lang) : T(cat.authority, lang),
      lawyer: true,
      lawyerNote: L('This is general legal information. Consult a lawyer or free legal aid (16699) before filing a case, signing anything, or if deadlines may apply.', 'এটি সাধারণ আইনি তথ্য। মামলা করার আগে, কিছু স্বাক্ষর করার আগে বা সময়সীমা থাকতে পারলে আইনজীবী বা বিনামূল্যে আইনগত সহায়তা (১৬৬৯৯) নিন।')
    };
  }

  function genericSteps(cat, lang) {
    const L = (en, bn) => (lang === 'bn' ? bn : en);
    const s = [
      L('Write down what happened: date, time, place, people involved.', 'কী ঘটেছে লিখে রাখুন: তারিখ, সময়, স্থান, জড়িত ব্যক্তি।'),
      L('Preserve evidence now (see checklist). Make copies; keep originals safe.', 'এখনই প্রমাণ সংরক্ষণ করুন (চেকলিস্ট দেখুন)। কপি করুন; মূল কপি নিরাপদে রাখুন।'),
      L(`Approach: ${T(cat.authority, lang)[0]}.`, `যোগাযোগ করুন: ${T(cat.authority, lang)[0]}।`),
      L('Use the Z-Rights Complaint Box to prepare a draft you can submit.', 'জমা দেওয়ার জন্য Z-Rights অভিযোগ বাক্সে খসড়া তৈরি করুন।'),
      L('Get free legal advice from 16699 if you are unsure.', 'নিশ্চিত না হলে ১৬৬৯৯ থেকে বিনামূল্যে আইনি পরামর্শ নিন।')
    ];
    return s;
  }

  /* ---------- adaptive land action planner ---------- */
  const LAND_QUESTIONS = [
    { id: 'docs', q: { en: 'Which documents do you have?', bn: 'আপনার কাছে কোন কাগজপত্র আছে?' }, options: [{ v: 'all', t: { en: 'Deed/khatian + death & warish certificate', bn: 'দলিল/খতিয়ান + মৃত্যু ও ওয়ারিশ সনদ' } }, { v: 'some', t: { en: 'Some of them', bn: 'কিছু আছে' } }, { v: 'none', t: { en: 'None / not sure', bn: 'নেই / নিশ্চিত নই' } }] },
    { id: 'when', q: { en: 'When were you (or your family) pushed out of possession?', bn: 'কখন আপনি (বা পরিবার) দখলচ্যুত হয়েছেন?' }, options: [{ v: 'lt6', t: { en: 'Within the last 6 months', bn: 'গত ৬ মাসের মধ্যে' } }, { v: 'gt6', t: { en: 'More than 6 months ago', bn: '৬ মাসের বেশি আগে' } }, { v: 'never', t: { en: 'We never had possession', bn: 'আমাদের কখনো দখল ছিল না' } }] },
    { id: 'threat', q: { en: 'Are there threats or violence?', bn: 'হুমকি বা সহিংসতা আছে কি?' }, options: [{ v: 'yes', t: { en: 'Yes', bn: 'হ্যাঁ' } }, { v: 'no', t: { en: 'No', bn: 'না' } }] },
    { id: 'mutation', q: { en: 'Has the land been mutated (namjari) after your father\'s death?', bn: 'বাবার মৃত্যুর পর জমির নামজারি হয়েছে কি?' }, options: [{ v: 'heirs', t: { en: 'Yes, in all heirs\' names', bn: 'হ্যাঁ, সব ওয়ারিশের নামে' } }, { v: 'other', t: { en: 'Yes, but only in uncle\'s/someone else\'s name', bn: 'হ্যাঁ, তবে শুধু চাচা/অন্যের নামে' } }, { v: 'no', t: { en: 'No / don\'t know', bn: 'না / জানি না' } }] }
  ];

  function landPlan(ans, lang = 'en') {
    const L = (en, bn) => (lang === 'bn' ? bn : en);
    const steps = [];
    const laws = [];
    const lc = KB.CATEGORIES.find((x) => x.id === 'land');
    if (ans.threat === 'yes') steps.push({ t: L('Safety first', 'আগে নিরাপত্তা'), d: L('Call 999 if in immediate danger. File a GD at the police station about threats (Penal Code s.506). If a clash is likely, an Executive Magistrate can act under CrPC s.145.', 'তাৎক্ষণিক বিপদে ৯৯৯-এ ফোন করুন। হুমকির বিষয়ে থানায় জিডি করুন (দণ্ডবিধি ৫০৬ ধারা)। সংঘর্ষের আশঙ্কা থাকলে নির্বাহী ম্যাজিস্ট্রেট ফৌজদারি কার্যবিধির ১৪৫ ধারায় ব্যবস্থা নিতে পারেন।') });
    steps.push({ t: L('Understand the ownership documents', 'মালিকানার কাগজপত্র বুঝুন'), d: ans.docs === 'all' ? L('Arrange them in order: your grandfather/father\'s deed → survey khatians (CS/SA/RS/BS) → father\'s death certificate → warish certificate. Use the Land Document Explainer to read them.', 'ক্রমানুসারে সাজান: দাদা/বাবার দলিল → জরিপ খতিয়ান (সিএস/এসএ/আরএস/বিএস) → বাবার মৃত্যু সনদ → ওয়ারিশ সনদ। ভূমি দলিল ব্যাখ্যাকারী দিয়ে পড়ুন।')
      : L('Collect missing papers: certified khatian copies (order via land.gov.bd or call 16122), certified deed copy from the Sub-Registry office, father\'s death certificate and a warish certificate from Union Parishad/Pourashava.', 'অনুপস্থিত কাগজ সংগ্রহ করুন: খতিয়ানের সার্টিফাইড কপি (land.gov.bd বা ১৬১২২), সাব-রেজিস্ট্রি অফিস থেকে দলিলের সার্টিফাইড কপি, বাবার মৃত্যু সনদ এবং ইউনিয়ন পরিষদ/পৌরসভা থেকে ওয়ারিশ সনদ।') });
    steps.push({ t: L('Identify the nature of the dispute', 'বিরোধের ধরন নির্ধারণ করুন'), d: L('Is it about (a) your inheritance share, (b) physical possession, (c) a forged deed/record, or (d) boundary? Use the Inheritance Calculator to estimate your family\'s share under the applicable personal law (children of a predeceased child inherit under MFLO 1961 s.4).', 'বিষয়টি কি (ক) উত্তরাধিকারের অংশ, (খ) দখল, (গ) জাল দলিল/রেকর্ড, নাকি (ঘ) সীমানা? প্রযোজ্য ব্যক্তিগত আইনে পরিবারের অংশ জানতে উত্তরাধিকার ক্যালকুলেটর ব্যবহার করুন।') });
    if (ans.mutation === 'other') {
      steps.push({ t: L('Challenge the wrong record', 'ভুল রেকর্ড চ্যালেঞ্জ করুন'), d: L('If mutation was done only in another heir\'s name, you can apply to the AC (Land) for review/correction of the mutation, and appeal to the ADC (Revenue) if refused. If a forged document was used, this may be an offence under the Land Crime Prevention and Remedy Act 2023 (s.5).', 'শুধু অন্য ওয়ারিশের নামে নামজারি হলে এসি (ল্যান্ড)-এর কাছে পুনর্বিবেচনা/সংশোধনের আবেদন, প্রত্যাখ্যাত হলে এডিসি (রাজস্ব)-এর কাছে আপিল করা যায়। জাল কাগজ ব্যবহার হলে এটি ভূমি অপরাধ প্রতিরোধ ও প্রতিকার আইন ২০২৩ (৫ ধারা) অনুযায়ী অপরাধ হতে পারে।') });
      laws.push(KB.LAW.lc5, KB.LAW.sat143);
    } else if (ans.mutation === 'no') {
      steps.push({ t: L('Apply for mutation in all heirs\' names', 'সব ওয়ারিশের নামে নামজারির আবেদন'), d: L('Apply online at mutation.land.gov.bd with the death certificate, warish certificate and khatian. A correct record strengthens your position.', 'মৃত্যু সনদ, ওয়ারিশ সনদ ও খতিয়ান দিয়ে mutation.land.gov.bd-তে অনলাইনে আবেদন করুন। সঠিক রেকর্ড আপনার অবস্থান শক্ত করে।') });
      laws.push(KB.LAW.sat143);
    }
    steps.push({ t: L('Apply to the Executive Magistrate', 'এক্সিকিউটিভ ম্যাজিস্ট্রেটের কাছে আবেদন'), d: L('Under the Land Crime Prevention and Remedy Act 2023 s.8, a person illegally dispossessed can apply to the Executive Magistrate. After hearing both sides and a site inquiry, possession can be restored; the application must be disposed of within 3 months. Obstructing the latest recorded owner is an offence under s.7 (up to 2 years).', 'ভূমি অপরাধ প্রতিরোধ ও প্রতিকার আইন ২০২৩-এর ৮ ধারায় অবৈধভাবে দখলচ্যুত ব্যক্তি এক্সিকিউটিভ ম্যাজিস্ট্রেটের কাছে আবেদন করতে পারেন। উভয় পক্ষের শুনানি ও সরেজমিন তদন্তের পর দখল পুনর্বহাল হতে পারে; আবেদন ৩ মাসের মধ্যে নিষ্পত্তি করতে হবে। সর্বশেষ রেকর্ডীয় মালিককে বাধা দেওয়া ৭ ধারায় অপরাধ (২ বছর পর্যন্ত)।') });
    if (ans.when === 'lt6') {
      steps.push({ t: L('Act within 6 months', '৬ মাসের মধ্যে পদক্ষেপ'), d: L('Because you were dispossessed within the last 6 months, a suit under Specific Relief Act s.9 may also be available: you only prove prior possession and dispossession without consent — no title dispute. The limit is 6 months from dispossession (Limitation Act 1908, First Schedule Art. 3). See a lawyer now.', 'গত ৬ মাসের মধ্যে দখলচ্যুত হওয়ায় সুনির্দিষ্ট প্রতিকার আইনের ৯ ধারায় মামলাও করা যেতে পারে: শুধু পূর্বের দখল ও সম্মতি ছাড়া দখলচ্যুতি প্রমাণ করতে হয় — মালিকানার বিরোধ নয়। সময়সীমা দখলচ্যুতি থেকে ৬ মাস (তামাদি আইন ১৯০৮, প্রথম তফসিল অনুচ্ছেদ ৩)। এখনই আইনজীবীর কাছে যান।') });
    } else {
      steps.push({ t: L('Review court remedies', 'আদালতের প্রতিকার পর্যালোচনা'), d: L('Other remedies: a civil suit for declaration of title (Specific Relief Act s.42) with recovery of possession (s.8), cancellation of a forged deed (s.39), or a partition suit among co-heirs. Partition disputes may require mediation at the Legal Aid Office first where notified (Legal Aid (Amendment) Act 2026, s.21B). Limitation periods apply — a lawyer must check them.', 'অন্যান্য প্রতিকার: স্বত্ব ঘোষণা (সুনির্দিষ্ট প্রতিকার আইন ৪২) ও দখল পুনরুদ্ধারের (৮) দেওয়ানি মামলা, জাল দলিল বাতিল (৩৯), বা ওয়ারিশদের মধ্যে বণ্টন মামলা। প্রজ্ঞাপিত এলাকায় বণ্টন বিরোধে আগে লিগ্যাল এইড অফিসে মধ্যস্থতা লাগতে পারে (আইনগত সহায়তা সংশোধন আইন ২০২৬, ২১খ)। তামাদির সময়সীমা আছে — আইনজীবী দিয়ে যাচাই করুন।') });
    }
    laws.push(KB.LAW.lc8, KB.LAW.lc7, KB.LAW.sra9, KB.LAW.lim3, KB.LAW.mflo4, KB.LAW.la2026);
    steps.push({ t: L('Try mediation, but document it', 'সালিশের চেষ্টা করুন, তবে লিখিত রাখুন'), d: L('Family/Union Parishad mediation (shalish) or free ADR at the District Legal Aid Office can settle inheritance disputes faster. Get any settlement in writing; transfer of land must still be registered.', 'পারিবারিক/ইউনিয়ন পরিষদের সালিশ বা জেলা লিগ্যাল এইড অফিসে বিনামূল্যে এডিআর দ্রুত সমাধান দিতে পারে। যেকোনো সমঝোতা লিখিত নিন; জমি হস্তান্তর অবশ্যই রেজিস্ট্রি করতে হবে।') });
    steps.push({ t: L('Prepare for professional consultation', 'আইনজীবীর সাথে পরামর্শের প্রস্তুতি'), d: L('Bring the checklist below and these questions: Which remedy fits my facts? What is the limitation period? What are the costs? Can I get free legal aid?', 'নিচের চেকলিস্ট ও এই প্রশ্নগুলো নিয়ে যান: আমার ঘটনায় কোন প্রতিকার উপযুক্ত? তামাদির মেয়াদ কত? খরচ কত? বিনামূল্যে আইনগত সহায়তা পাব কি?') });
    const urgency = ans.threat === 'yes' || ans.when === 'lt6';
    return {
      kind: 'plan', emergency: ans.threat === 'yes', confidence: 'partial', title: L('Your legal action plan', 'আপনার আইনি কর্মপরিকল্পনা'),
      steps, laws: laws.map((l) => ({ ...l, text: T(l, lang) })),
      checklist: T(lc.evidence, lang).concat(L('Father\'s death certificate', 'বাবার মৃত্যু সনদ')),
      authority: T(lc.authority, lang),
      lawyer: true,
      lawyerNote: urgency ? L('Professional legal advice is strongly recommended NOW because a deadline or safety risk may apply.', 'সময়সীমা বা নিরাপত্তা ঝুঁকি থাকায় এখনই আইনজীবীর পরামর্শ জোরালোভাবে প্রয়োজন।') : L('A lawyer should review your documents before you file anything.', 'কিছু দাখিলের আগে আইনজীবী দিয়ে কাগজপত্র যাচাই করান।'),
      disclaimer: L('This is guidance, not a determination of ownership or a substitute for legal advice.', 'এটি নির্দেশনা মাত্র; মালিকানা নির্ধারণ বা আইনি পরামর্শের বিকল্প নয়।')
    };
  }

  /* ---------- complaint draft generator ---------- */
  function draftComplaint(d, lang = 'en') {
    const cat = KB.CATEGORIES.find((c) => c.id === d.category) || KB.CATEGORIES[0];
    const auth = T(cat.authority, lang)[0];
    const today = new Date().toISOString().slice(0, 10);
    if (lang === 'bn') {
      return `বরাবর,\n${auth}\n\nবিষয়: ${T(cat.name, 'bn')} সংক্রান্ত অভিযোগ।\n\nজনাব,\nআমি ${d.name || '[আপনার নাম]'}, ঠিকানা: ${d.address || '[ঠিকানা]'}, মোবাইল: ${d.phone || '[মোবাইল]'}। বিনীত নিবেদন এই যে, গত ${toBnDigits(d.date || '[তারিখ]')} তারিখে ${d.location || '[স্থান]'}-এ নিম্নলিখিত ঘটনা ঘটে:\n\n${d.description || '[ঘটনার বিস্তারিত বিবরণ]'}\n\n${d.witness ? 'সাক্ষী: ' + d.witness + '\n\n' : ''}সংযুক্ত প্রমাণ: ${d.evidenceNames && d.evidenceNames.length ? d.evidenceNames.join(', ') : '[প্রমাণের তালিকা]'}\n\nঅতএব, বিষয়টি তদন্ত করে প্রয়োজনীয় আইনগত ব্যবস্থা গ্রহণের জন্য বিনীত অনুরোধ জানাচ্ছি।\n\nবিনীত,\n${d.name || '[নাম ও স্বাক্ষর]'}\nতারিখ: ${toBnDigits(today)}\nZ-Rights রেফারেন্স: ${d.ref || '—'} (এটি পুলিশের জিডি/এজাহার নম্বর নয়)`;
    }
    return `To,\n${auth}\n\nSubject: Complaint regarding ${T(cat.name, 'en')}.\n\nSir/Madam,\nI, ${d.name || '[Your name]'}, of ${d.address || '[Address]'}, mobile ${d.phone || '[Mobile]'}, respectfully state that on ${d.date || '[date]'} at ${d.location || '[place]'} the following incident occurred:\n\n${d.description || '[Detailed description of the incident]'}\n\n${d.witness ? 'Witness(es): ' + d.witness + '\n\n' : ''}Evidence attached: ${d.evidenceNames && d.evidenceNames.length ? d.evidenceNames.join(', ') : '[list of evidence]'}\n\nI therefore request you to kindly investigate the matter and take necessary legal action.\n\nYours faithfully,\n${d.name || '[Name & signature]'}\nDate: ${today}\nZ-Rights reference: ${d.ref || '—'} (this is NOT an official police GD/FIR number)`;
  }

  /* ---------- inheritance calculator ---------- */
  // Simplified Hanafi rules as applied in Bangladesh + MFLO 1961 s.4.
  function frac(n, d) { return { n, d }; }
  function gcd(a, b) { return b ? gcd(b, a % b) : a; }
  function toFrac(x) { // approximate decimal to fraction with denominator up to 2400
    for (let d = 1; d <= 2400; d++) { const n = Math.round(x * d); if (Math.abs(n / d - x) < 1e-9) { const g = gcd(n, d); return `${n / g}/${d / g}`; } }
    return x.toFixed(4);
  }

  function inheritance(inp, lang = 'en') {
    const L = (en, bn) => (lang === 'bn' ? bn : en);
    const law = inp.law || 'muslim';
    const total = Number(inp.estate) || 0;
    const notes = [];
    if (law === 'hindu') {
      return { law, rows: [], notes: [L('Hindu inheritance in Bangladesh follows the Dayabhaga school (uncodified). Generally sons inherit equally; a widow takes a limited (life) interest; daughters inherit in limited circumstances. Rules are complex — please consult a lawyer. The calculator does not compute Hindu shares to avoid giving wrong figures.', 'বাংলাদেশে হিন্দু উত্তরাধিকার দায়ভাগ মতবাদ (অসংহিতাবদ্ধ) অনুসরণ করে। সাধারণত পুত্ররা সমান অংশ পায়; বিধবা জীবনস্বত্ব পান; কন্যারা সীমিত ক্ষেত্রে উত্তরাধিকারী হন। নিয়ম জটিল — আইনজীবীর পরামর্শ নিন। ভুল হিসাব এড়াতে ক্যালকুলেটর হিন্দু অংশ হিসাব করে না।')] };
    }
    if (law === 'christian') {
      const kids = (+inp.sons || 0) + (+inp.daughters || 0);
      const rows = [];
      const spouse = inp.deceasedSex === 'male' ? (+inp.wives > 0) : !!inp.husband;
      if (spouse && kids) { rows.push({ heir: L('Spouse', 'স্বামী/স্ত্রী'), share: 1 / 3 }); for (let i = 0; i < kids; i++) rows.push({ heir: L('Child', 'সন্তান') + ' ' + (i + 1), share: 2 / 3 / kids }); }
      else if (kids) for (let i = 0; i < kids; i++) rows.push({ heir: L('Child', 'সন্তান') + ' ' + (i + 1), share: 1 / kids });
      else if (spouse) { rows.push({ heir: L('Spouse', 'স্বামী/স্ত্রী'), share: 1 / 2 }); notes.push(L('Remaining 1/2 goes to other kindred — consult a lawyer.', 'বাকি ১/২ অন্যান্য আত্মীয় পাবেন — আইনজীবীর পরামর্শ নিন।')); }
      notes.push(L('Based on Succession Act, 1925 (s.33 onward). Verify with a lawyer.', 'উত্তরাধিকার আইন, ১৯২৫ (৩৩ ধারা থেকে) অনুযায়ী। আইনজীবী দিয়ে যাচাই করুন।'));
      return finish(rows, total, notes, lang);
    }

    // ---- Muslim (Hanafi) ----
    const male = inp.deceasedSex === 'male';
    const wives = male ? (+inp.wives || 0) : 0;
    const husband = !male && !!inp.husband;
    let sons = +inp.sons || 0, daughters = +inp.daughters || 0;
    const pSons = +inp.pdSonChildren || 0; // MFLO s.4: children of predeceased sons -> treat as sons' share holders
    const pDaus = +inp.pdDaughterChildren || 0;
    const father = !!inp.father, mother = !!inp.mother;
    let brothers = +inp.brothers || 0, sisters = +inp.sisters || 0;
    // MFLO s.4: each predeceased son/daughter counts as a son/daughter; their share passes to their children
    const predSons = +inp.predeceasedSons || 0, predDaus = +inp.predeceasedDaughters || 0;
    const effSons = sons + predSons, effDaus = daughters + predDaus;
    const children = effSons + effDaus > 0;
    const siblingsExcluded = effSons > 0 || father;
    const siblingsCount = brothers + sisters;
    const shares = [];
    let fixed = 0;

    if (husband) { const s = children ? 1 / 4 : 1 / 2; shares.push({ key: 'husband', heir: L('Husband', 'স্বামী'), share: s, base: children ? '1/4' : '1/2' }); fixed += s; }
    if (wives) { const s = children ? 1 / 8 : 1 / 4; shares.push({ key: 'wives', heir: L(`Wife/wives (${wives}, shared)`, `স্ত্রী (${toBnDigits(wives)} জন, ভাগাভাগি)`), share: s, base: children ? '1/8' : '1/4', count: wives }); fixed += s; }

    const spouseShare = fixed;
    if (mother) {
      let s;
      if (children || siblingsCount >= 2) s = 1 / 6;
      else if (father && (husband || wives)) { s = (1 - spouseShare) / 3; notes.push(L('Umariyyatain case: mother takes 1/3 of the remainder after the spouse.', 'উমারিয়াতাইন: স্বামী/স্ত্রীর অংশের পর অবশিষ্টের ১/৩ মা পাবেন।')); }
      else s = 1 / 3;
      shares.push({ key: 'mother', heir: L('Mother', 'মা'), share: s }); fixed += s;
    }
    if (father && children) { shares.push({ key: 'father', heir: L('Father', 'বাবা'), share: 1 / 6 }); fixed += 1 / 6; }

    // daughters as sharers when no sons
    if (effSons === 0 && effDaus > 0) { const s = effDaus === 1 ? 1 / 2 : 2 / 3; shares.push({ key: 'daughters', heir: L('Daughter(s)', 'কন্যা'), share: s, count: effDaus }); fixed += s; }
    // sisters as sharers (no son, father, daughter, brother)
    let sistersResiduary = false;
    if (!siblingsExcluded && sisters > 0 && brothers === 0) {
      if (effDaus === 0) { const s = sisters === 1 ? 1 / 2 : 2 / 3; shares.push({ key: 'sisters', heir: L('Full sister(s)', 'আপন বোন'), share: s, count: sisters }); fixed += s; }
      else sistersResiduary = true;
    }

    // 'Awl (increase) if over-subscribed
    if (fixed > 1 + 1e-9) { notes.push(L(`'Awl applied: fixed shares (${toFrac(fixed)}) exceed the estate and are reduced proportionally.`, `আউল প্রয়োগ: নির্ধারিত অংশ (${toFrac(fixed)}) সম্পত্তির চেয়ে বেশি, তাই আনুপাতিক হারে কমানো হয়েছে।`)); shares.forEach((s) => (s.share /= fixed)); fixed = 1; }

    let residue = 1 - fixed;
    const residuaries = [];
    if (effSons > 0) { residuaries.push({ key: 'children', sons: effSons, daus: effDaus }); }
    else if (father) residuaries.push({ key: 'father' });
    else if (!siblingsExcluded && (brothers > 0 || sistersResiduary)) residuaries.push({ key: 'siblings' });

    if (residue > 1e-9 && residuaries.length) {
      const r = residuaries[0];
      if (r.key === 'children') {
        const units = r.sons * 2 + r.daus;
        shares.push({ key: 'sons', heir: L('Son(s) — each gets 2 parts', 'পুত্র — প্রত্যেকে ২ অংশ'), share: residue * (r.sons * 2) / units, count: r.sons });
        if (r.daus) shares.push({ key: 'daughters', heir: L('Daughter(s) — each gets 1 part', 'কন্যা — প্রত্যেকে ১ অংশ'), share: residue * r.daus / units, count: r.daus });
      } else if (r.key === 'father') {
        const f = shares.find((s) => s.key === 'father');
        if (f) { f.share += residue; f.heir += L(' (+ residue)', ' (+ অবশিষ্ট)'); } else shares.push({ key: 'father', heir: L('Father (residuary)', 'বাবা (অবশিষ্টভোগী)'), share: residue });
      } else if (r.key === 'siblings') {
        const units = brothers * 2 + sisters;
        if (brothers) shares.push({ key: 'brothers', heir: L('Full brother(s) — 2 parts each', 'আপন ভাই — প্রত্যেকে ২ অংশ'), share: residue * brothers * 2 / units, count: brothers });
        if (sisters) shares.push({ key: 'sisters', heir: L('Full sister(s) — 1 part each', 'আপন বোন — প্রত্যেকে ১ অংশ'), share: residue * sisters / units, count: sisters });
      }
      residue = 0;
    }
    // Radd (return) to sharers except spouse
    if (residue > 1e-9) {
      const nonSpouse = shares.filter((s) => s.key !== 'husband' && s.key !== 'wives');
      const sum = nonSpouse.reduce((a, s) => a + s.share, 0);
      if (sum > 0) { nonSpouse.forEach((s) => (s.share += residue * s.share / sum)); notes.push(L('Radd applied: the surplus returned to blood relatives in proportion (not to spouse).', 'রদ্দ প্রয়োগ: উদ্বৃত্ত অংশ আনুপাতিক হারে রক্তসম্পর্কীয়দের ফেরত (স্বামী/স্ত্রী বাদে)।')); }
      else if (shares.length) { shares[0].share += residue; notes.push(L('Only the spouse survives: the remainder is shown with the spouse; in practice it may pass to distant kindred or the State — consult a lawyer.', 'শুধু স্বামী/স্ত্রী জীবিত: অবশিষ্ট অংশ এখানে তাঁর সাথে দেখানো হয়েছে; বাস্তবে দূরবর্তী আত্মীয় বা রাষ্ট্রে যেতে পারে — আইনজীবীর পরামর্শ নিন।')); }
    }
    if (predSons || predDaus) notes.push(L('Muslim Family Laws Ordinance 1961, s.4: children of a predeceased son/daughter take the share their parent would have taken (included in the sons/daughters count above).', 'মুসলিম পারিবারিক আইন অধ্যাদেশ ১৯৬১, ৪ ধারা: মৃত পুত্র/কন্যার সন্তানরা তাদের পিতা/মাতা যে অংশ পেতেন তা পায় (উপরে পুত্র/কন্যার সংখ্যায় অন্তর্ভুক্ত)।'));
    if (siblingsExcluded && siblingsCount) notes.push(L('Brothers/sisters are excluded because a son or the father survives.', 'পুত্র বা বাবা জীবিত থাকায় ভাই-বোন বঞ্চিত।'));
    notes.push(L('Simplified Hanafi calculation for estimation only. Does not cover grandparents, half-siblings, debts, will (wasiyat, max 1/3) or funeral costs — these come out of the estate first. Confirm with a lawyer.', 'শুধু অনুমানের জন্য সরলীকৃত হানাফি হিসাব। দাদা-দাদি, বৈমাত্রেয় ভাই-বোন, ঋণ, অসিয়ত (সর্বোচ্চ ১/৩) বা দাফন খরচ অন্তর্ভুক্ত নয় — এগুলো আগে সম্পত্তি থেকে বাদ যায়। আইনজীবী দিয়ে নিশ্চিত হোন।'));
    return finish(shares, total, notes, lang);
  }

  function finish(rows, total, notes, lang) {
    return {
      rows: rows.map((r) => ({ ...r, fraction: toFrac(r.share), percent: (r.share * 100).toFixed(2), amount: total ? +(total * r.share).toFixed(2) : null, each: r.count > 1 && total ? +(total * r.share / r.count).toFixed(2) : null })),
      notes
    };
  }

  /* ---------- document intelligence ---------- */
  const FIELD_RX = {
    owner: [/(?:owner|name of owner|buyer|মালিক|মালিকের নাম|গ্রহীতা|ক্রেতা)\s*[:：\-]\s*([^\n,;|]+)/i, /(?:^|\n)\s*(?:name|নাম)\s*[:：\-]\s*([^\n,;|]+)/i],
    father: [/(?:father|father's name|s\/o|পিতা|পিতার নাম|পিং)\s*[:：\-]?\s*([^\n,;|]+)/i],
    mouza: [/(?:mouza|মৌজা)\s*[:：\-]?\s*([^\n,;|]+)/i],
    jl: [/(?:j\.?\s*l\.?\s*(?:no\.?)?|জে\.?\s*এল\.?\s*(?:নং|নম্বর)?)\s*[:：\-]?\s*([০-৯\d]+)/i],
    dag: [/(?:dag|plot)\s*(?:no\.?|number)?\s*[:：\-]?\s*([০-৯\d][০-৯\d\/,\s]*)/i, /দাগ\s*(?:নং|নম্বর)?\s*[:：\-]?\s*([০-৯\d][০-৯\d\/,\s]*)/],
    khatian: [/(?:khatian|khatiyan|খতিয়ান|খতিয়ান)\s*(?:no\.?|নং|নম্বর)?\s*[:：\-]?\s*([০-৯\d]+)/i],
    area: [/(?:area|quantity|land amount|পরিমাণ|পরিমান|জমির পরিমাণ)\s*[:：\-]?\s*([০-৯\d.]+\s*(?:decimal|decimals|শতাংশ|শতক|acre|একর)?)/i],
    deedNo: [/(?:deed\s*no\.?|দলিল\s*(?:নং|নম্বর))\s*[:：\-]?\s*([০-৯\d\/\-]+)/i],
    date: [/(?:date|তারিখ)\s*[:：\-]?\s*([০-৯\d]{1,2}[\/\-.][০-৯\d]{1,2}[\/\-.][০-৯\d]{2,4})/i]
  };
  const FIELD_LABEL = { owner: { en: 'Owner / party name', bn: 'মালিক / পক্ষের নাম' }, father: { en: 'Father\'s name', bn: 'পিতার নাম' }, mouza: { en: 'Mouza', bn: 'মৌজা' }, jl: { en: 'J.L. no.', bn: 'জে.এল. নং' }, dag: { en: 'Dag (plot) no.', bn: 'দাগ নং' }, khatian: { en: 'Khatian no.', bn: 'খতিয়ান নং' }, area: { en: 'Area', bn: 'পরিমাণ' }, deedNo: { en: 'Deed no.', bn: 'দলিল নং' }, date: { en: 'Date', bn: 'তারিখ' } };

  function extractFields(text) {
    const out = {};
    for (const [k, rxs] of Object.entries(FIELD_RX)) for (const rx of rxs) { const m = (text || '').match(rx); if (m) { out[k] = m[1].trim(); break; } }
    return out;
  }
  function detectDocType(text, lang) {
    const t = (text || '').toLowerCase();
    const L = (en, bn) => (lang === 'bn' ? bn : en);
    if (/khatian|khatiyan|খতিয়ান|খতিয়ান|পর্চা|record of rights/.test(t)) return L('Khatian / Record of Rights', 'খতিয়ান / স্বত্বলিপি');
    if (/deed|kabala|dolil|দলিল|কবলা|হেবা/.test(t)) return L('Land deed (dolil)', 'জমির দলিল');
    if (/gazette|গেজেট/.test(t)) return L('Gazette notification', 'গেজেট বিজ্ঞপ্তি');
    if (/legal notice|আইনি নোটিশ|উকিল নোটিশ/.test(t)) return L('Legal notice', 'আইনি নোটিশ');
    if (/memo|স্মারক|গণপ্রজাতন্ত্রী|government of/.test(t)) return L('Government letter', 'সরকারি পত্র');
    if (/complaint|অভিযোগ|এজাহার|fir|জিডি/.test(t)) return L('Complaint document', 'অভিযোগ সংক্রান্ত কাগজ');
    return L('Unknown — please check manually', 'অজানা — নিজে যাচাই করুন');
  }
  const norm = (s) => toEnDigits(String(s || '')).toLowerCase().replace(/\s+/g, ' ').replace(/[^\p{L}\p{N} .\/]/gu, '').trim();
  function similar(a, b) {
    a = norm(a); b = norm(b); if (!a || !b) return 1; if (a === b) return 1;
    const m = [...Array(a.length + 1)].map((_, i) => [i]);
    for (let j = 1; j <= b.length; j++) m[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return 1 - m[a.length][b.length] / Math.max(a.length, b.length);
  }
  function compareDocs(docs, lang = 'en') {
    const L = (en, bn) => (lang === 'bn' ? bn : en);
    const fields = docs.map((d) => extractFields(d.text));
    const rows = []; const flags = [];
    for (const k of Object.keys(FIELD_LABEL)) {
      const vals = fields.map((f) => f[k] || '');
      if (vals.every((v) => !v)) continue;
      let status = 'match';
      const present = vals.filter(Boolean);
      if (present.length < vals.length) status = 'missing';
      else {
        const numeric = ['jl', 'dag', 'khatian', 'deedNo', 'area'].includes(k);
        for (let i = 1; i < vals.length; i++) {
          if (numeric ? norm(vals[0]).replace(/[^\d.\/]/g, '') !== norm(vals[i]).replace(/[^\d.\/]/g, '') : similar(vals[0], vals[i]) < 0.85) status = 'mismatch';
          else if (!numeric && norm(vals[0]) !== norm(vals[i]) && status !== 'mismatch') status = 'minor';
        }
      }
      rows.push({ field: T(FIELD_LABEL[k], lang), values: vals, status });
      if (status === 'mismatch') flags.push(L(`${T(FIELD_LABEL[k], 'en')} differs across documents: "${vals.join('" vs "')}".`, `${T(FIELD_LABEL[k], 'bn')} কাগজগুলোতে ভিন্ন: "${vals.join('" বনাম "')}"।`));
      if (status === 'minor') flags.push(L(`${T(FIELD_LABEL[k], 'en')} has a spelling variation: "${vals.join('" vs "')}" — may be the same person/place, confirm.`, `${T(FIELD_LABEL[k], 'bn')}-এ বানানের পার্থক্য: "${vals.join('" বনাম "')}" — একই ব্যক্তি/স্থান হতে পারে, নিশ্চিত হোন।`));
    }
    return { rows, flags, note: L('Inconsistency detection is not authenticity verification. Only the AC (Land) office, Sub-Registry office or a court can officially verify records.', 'অসঙ্গতি শনাক্তকরণ মানে সত্যতা যাচাই নয়। শুধু এসি (ল্যান্ড) অফিস, সাব-রেজিস্ট্রি অফিস বা আদালত আনুষ্ঠানিকভাবে যাচাই করতে পারে।') };
  }
  function explainDoc(text, lang = 'en') {
    const L = (en, bn) => (lang === 'bn' ? bn : en);
    const fields = extractFields(text);
    const t = (text || '').toLowerCase();
    const terms = KB.LAND.terms.filter((x) => x.k.some((k) => t.includes(k.toLowerCase()))).map((x) => T(x, lang));
    const dates = (toEnDigits(text).match(/\b\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\b/g) || []).slice(0, 6);
    return {
      type: detectDocType(text, lang),
      fields: Object.entries(fields).map(([k, v]) => ({ label: T(FIELD_LABEL[k], lang), value: v })),
      dates, terms,
      laws: /khatian|খতিয়ান|খতিয়ান|mutation|নামজারি/.test(t) ? [KB.LAW.sat143, KB.LAW.sat144] : /deed|দলিল/.test(t) ? [KB.LAW.pc467, KB.LAW.reg2026, KB.LAW.lc5] : [],
      questions: [
        L('Is this the latest survey record / is there a newer khatian?', 'এটি কি সর্বশেষ জরিপ রেকর্ড / নতুন খতিয়ান আছে কি?'),
        L('Does the chain of deeds (bia dolil) connect to the current holder?', 'দলিলের ধারা (বায়া দলিল) কি বর্তমান মালিক পর্যন্ত যুক্ত?'),
        L('Is the mutation done and LD tax up to date?', 'নামজারি হয়েছে এবং খাজনা হালনাগাদ কি?'),
        L('Is there any pending case or encumbrance on this land?', 'এই জমিতে কোনো মামলা বা দায় আছে কি?')
      ],
      warning: L('This explanation does not establish legal ownership or verify authenticity.', 'এই ব্যাখ্যা আইনগত মালিকানা প্রতিষ্ঠা বা সত্যতা যাচাই করে না।')
    };
  }

  const DEMO_DOCS = [
    { name: 'Deed_fictional.txt', text: 'SALE DEED (Saf Kabala) — FICTIONAL DEMO\nDeed No: 4521/2015\nDate: 12/03/2015\nSeller: Jamal Hossain\nBuyer: Abdul Karim\nFather: Rahim Uddin\nMouza: Shibganj\nJ.L. No: 45\nKhatian No: 312\nDag No: 1023\nArea: 33 decimal' },
    { name: 'Khatian_fictional.txt', text: 'KHATIAN (BS Record of Rights) — FICTIONAL DEMO\nMouza: Shibganj\nJ.L. No: 45\nKhatian No: 312\nName: Abdul Kariim\nFather: Rahim Uddin\nDag No: 1032\nArea: 30 decimal' }
  ];

  const ENGINE = { answer, landPlan, LAND_QUESTIONS, classify, retrieve, isEmergency, draftComplaint, inheritance, extractFields, compareDocs, explainDoc, detectDocType, DEMO_DOCS, toBnDigits, toEnDigits };
  if (typeof module !== 'undefined' && module.exports) module.exports = ENGINE; else root.ZEngine = ENGINE;
})(typeof window !== 'undefined' ? window : globalThis);
