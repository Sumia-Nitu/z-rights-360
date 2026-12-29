# Z-Rights 360° ⚖️ — Bangladesh Citizen Legal Intelligence Platform

![Node.js](https://img.shields.io/badge/Node.js-18%2B-green) ![No dependencies](https://img.shields.io/badge/dependencies-0-blue) ![Bangla | English](https://img.shields.io/badge/language-Bangla%20%7C%20English-red) ![License: MIT](https://img.shields.io/badge/license-MIT-yellow)

Bangla + English · AI Legal Assistant · Voice input & read-aloud · Complaint Box · Land Law · Citizen Rights · New Laws & Gazette · National Dashboard

## 🌐 Live demo (GitHub Pages)
After enabling GitHub Pages (Settings → Pages → branch `main`, folder `/docs`), the offline version runs at
`https://<your-username>.github.io/z-rights-360/` — no server needed.

## ▶ Without Node.js (quickest)
Double-click `public/index.html`, or the single-file `dist/z-rights-360.html`. Everything works with the offline legal engine.
Saving complaints to the server and the online AI chatbot need Node.js.
To rebuild the single file after editing: `node build-phone.js`.

## ▶ How to run (VS Code)
1. Install **Node.js 18 or newer** from https://nodejs.org (no other packages needed).
2. Open the `z-rights-360` folder in VS Code (**File → Open Folder**).
3. Open the terminal (**Ctrl + `**) and run:
   ```bash
   node server.js
   ```
   (or `npm start`)
4. Open **http://localhost:3000** in Chrome or Edge.

### Turn on the full AI chatbot (optional)
Without a key the site uses its built-in **offline legal engine**. It still classifies problems, cites laws, builds action plans, drafts complaints, calculates inheritance and compares documents.
For free-form AI answers:
1. Copy `.env.example` to a new file named `.env`.
2. Paste ONE key, for example `GEMINI_API_KEY=...`. Google Gemini has a free tier: https://aistudio.google.com/apikey
3. Restart with `node server.js`. The terminal shows `AI mode: gemini`.

The AI only receives excerpts from the verified knowledge base. It is told never to invent sections, to cite sources, and to give a confidence level.

## 🆕 Version 2 — what was added
- **Every law re-verified** against bdlaws.minlaw.gov.bd on 27 Nov 2026: **88 provisions from 27 Acts/the Constitution**, each linked to its exact official section page. Includes 2026 changes: CrPC (Amendment) Act 2026 (new arrest rules, 15-day remand cap), Cyber Suraksha Ain 2026, Personal Data Protection Act 2026, Land Use Act 2026, Registration (Amendment) Act 2026, Legal Aid (Amendment) Act 2026, Nari O Shishu (Amendment) Act 2026, Labour (Amendment) Act 2026, Enforced Disappearance Act 2026.
- **Security**: phone-OTP login, roles (citizen / lawyer / officer / admin), AES-256-GCM encryption at rest, tamper-evident audit log, access history — see `SECURITY.md`.
- **Government integration layer** (`lib/integrations.js`): signed submission packages now; live API mode when an agency agreement exists.
- **Privacy & data law**: privacy policy page, consent, retention auto-delete, export & erase my data (PDPA 2026).
- **Real data only**: no sample numbers; dashboard shows real aggregated complaints (k-anonymity ≥ 5) and admin-imported official statistics with source; gazette & lawyer lists filled only by verified admin entries.
- **Accessibility**: large text, high contrast, simple (low-literacy, audio-first) mode, 2G data saver, offline cache (service worker), SMS & USSD endpoints with a simulator.
- **AI safety**: citation validator flags any section not in the verified KB, lawyer review queue, lawyer-approved answers reused with a badge, evaluation suite `node test/eval.js`.

## 👤 Roles
Log in with your phone (in development the OTP code prints in the terminal). Put your number in `ADMIN_PHONES` in `.env` to become admin, then assign others as **lawyer** (after Bar Council check), **officer** (with an agency) or **citizen** in the Admin console.

## 🗂 Project structure
```
server.js          Node server: static files, AI proxy, complaint storage API
public/index.html  App shell
public/styles.css  Design (Bangladesh green/red, Hind Siliguri for Bangla)
public/i18n.js     All UI text in English + Bangla
public/kb.js       VERIFIED LEGAL KNOWLEDGE BASE (laws, sections, sources, status, dates)
public/engine.js   Offline legal intelligence engine (classifier, action planner,
                   inheritance calculator, OCR field extraction, document comparison)
public/app.js      Main pages
public/app-account.js  Login, account, privacy, accessibility, SMS, admin/officer/lawyer consoles
lib/security.js    Encryption, sessions, OTP, audit log, redaction
lib/integrations.js Government connectors
lib/review.js      AI citation validator + lawyer review queue
lib/sms.js         SMS / USSD
test/eval.js       Legal accuracy test suite
SECURITY.md        Security design
data/              Complaints saved with consent (complaints.json + uploads/)
```

## ✨ Features mapped to the brief
| Requirement | Where |
|---|---|
| Bangla / English, with answers in the chosen language | Top-bar button. Every page, answer, draft and plan switches language |
| Audio | 🔊 Listen on every answer and card, Auto-read toggle, 🎤 voice input (bn-BD / en-US) |
| AI chatbot, action planner | **AI Legal Assistant**: emergency detection, clarifying questions, adaptive action plan, confidence indicator, lawyer flag, sources |
| 1. Complaint Box | 10 categories with authority routing; full form (date, location, evidence upload, witness, danger, language, consent); AI assistance (category check, authority, laws, Bangla/English draft, evidence checklist, next steps, emergency contacts); tracking with Z-Rights ref, status, official reference, reminders (.ics), access history |
| 2. Land Law | LD-tax guide, Document Explainer (Bangla+English OCR via Tesseract.js), Inheritance Calculator (Muslim Hanafi + MFLO s.4, Christian; Hindu shows guidance only), Document Comparison (fictional demo flags name/dag/area mismatches), Mutation Guide, Dispute Assistant, Record Checklist |
| 3. Citizen Rights | Each page has: what the right is, law, Act & section, Bangla and English explanations, examples, what to do, authority, documents, official source, last-verified date, lawyer-review flag, related complaint |
| 4. New Legislation & Gazette | New laws, amendment comparison (previous vs updated + AI explanation + impact detector), gazette table, proposed bills (labelled NOT ENACTED), legal alerts |
| Safety Mode | Private (device-only) storage, anonymous mode, consent gate, warning before sharing documents, access history, **Quick exit** button, no public display of accusations |
| Extra tools | Emergency Help, Find a Lawyer, Document Generator, Quiz, Notifications (follow topics + browser notifications), Awareness simulations, National Dashboard |

## ⚠️ Honesty rules built in
- A Z-Rights reference number is **not** an official GD/FIR number.
- Land tools **never** declare ownership or verify authenticity. They only explain documents and flag inconsistencies.
- Every legal provision is marked **Verified** or **Awaiting lawyer review**. Where the section number was not confirmed, the knowledge base says "verify section" instead of guessing.
- Dashboard figures marked *sample*, gazette entries marked *DEMO* and lawyer listings marked *DEMO* are placeholders. Replace them with official data before any real launch.
- Knowledge base last checked: **27 Nov 2026** (88 provisions). Laws change — re-check every few months. Confirm the current text at http://bdlaws.minlaw.gov.bd and https://legislativediv.gov.bd before relying on it.

## 🔧 Updating the legal content
Edit `public/kb.js`. Add a law, right, amendment or gazette entry by copying an existing block. Then set `status: 'verified'` only after you have checked it against the official source.

## 👩‍💻 Author
Mst. Sumia Sharmin Nitu · License: MIT (see `LICENSE`)
