# Z-Rights 360° — Security design

| Threat | Protection in this code |
|---|---|
| Stolen database / disk | Every data file and every evidence file is encrypted with **AES-256-GCM** (`lib/security.js`). Keys live outside the data (env vars or `data/.*.key`, mode 600). |
| Account takeover | Login by **phone + 6-digit OTP**: hashed, 5-minute expiry, 5 tries max, 3 requests / 15 min per number, 10 / 15 min per IP. |
| Session theft | HMAC-signed session token in an **HttpOnly, SameSite=Strict** cookie (`Secure` over HTTPS); server-side revocation on logout / account deletion. |
| CSRF | All state-changing API calls require the `X-ZR: 1` header + SameSite=Strict cookie. |
| Unauthorised reading of complaints | Role-based access: owner, admin, or an officer of an agency the citizen **explicitly shared with**. Anonymous complaints use a 80-bit secret access code (only its hash is stored). |
| Insider misuse | Every view/update/download is written to the complaint's access history (shown to the citizen) and to a **hash-chained audit log**; the admin console verifies the chain and shows tampering. |
| XSS / clickjacking | Strict Content-Security-Policy (no inline scripts), output escaping everywhere, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`. |
| Abuse / DoS | Per-IP rate limits (API, chat, complaints, OTP), body size limits, evidence ≤ 8 MB × 10. |
| Leaking personal data to AI providers | Phone numbers, ID numbers and e-mails are **redacted** before any text leaves the server. |
| NID exposure | The NID is never stored — only an HMAC-pepper hash. |
| Over-retention | Automatic deletion after `RETENTION_DAYS`; users can export (PDPA 2026 s.11) and erase (s.13) their data. |

## Before a real public launch
1. Run behind HTTPS (e.g. Nginx/Caddy) and set `ZR_COOKIE_SECURE=1`.
2. Move keys to a secrets manager; back up encrypted data and keys **separately**.
3. Replace the JSON-file store with PostgreSQL (encrypted columns) for many users; keep the same API.
4. Commission an independent penetration test and a data-protection impact assessment.
5. Write a breach-response plan (notify the National Data Management Authority under PDPA 2026 s.20).
