# Security & Privacy Report — CheckerPay Ghana

*Date: 2026-12-21 | Standard: OWASP Top 10, Ghana Act 843, Act 772, Act 1038*

## 1. Ghana Data Protection Act, 2012 (Act 843) Controls
- **Zero-Persistence Pathway Advisor**: Candidate grades, index numbers, and exam-identifying inputs are evaluated strictly in RAM inside `EphemeralMemoryVault` and discarded immediately on response (`0` DB writes verified by `test_act_843_zero_persistence_invariant`).
- **Explicit Consent Gating**: Server rejects `POST /api/advisor/analyze` if `consent_given` is false (`400`). Browsing public university cut-offs (`/advisor` Explorer tab) no longer auto-checks consent.
- **Data Minimization & Redaction**: Voucher PINs and SMS API keys are redacted in logs; customer phones are SHA-256 hashed in `compliance_audit_ledger` (`CUST-...`); `/health` exposes no stock/table counts.

## 2. Authentication, Authorization & Access Control
- **Stealth Operations Gate**: Provisioned surface returns `404` without valid session, gate key, or allowlisted IP. No public page, nav, footer, or sitemap references admin.
- **Strict `ADMIN_PASSWORD` Env Override**: When `ADMIN_PASSWORD` is configured, login verifies exclusively against it (never falls back to default DB password hash).
- **Brute-Force Lockout Enforced**: Gate tokens no longer reset failed login counters or lift IP lockouts.
- **Signed Sessions & CSRF**: `HttpOnly`, `SameSite=Lax`, `Secure` (on HTTPS) cookies with HMAC-SHA256 + IP/UA fingerprint + 30-min timeout; `Origin`/`Referer` CSRF verification on cookie-authenticated admin mutations.
- **Order-Scoped Authorization**: `order_access_token` (HMAC-SHA256) protects order cancellation and unmasked status polling; `/lookup?q=<phone>` masks both PINs and `order_reference` to prevent 2-click IDOR theft.
- **Advisor Paywall Auth**: Server defaults `tier="FREE"` and ignores client `req.tier` unless backed by a verified `PAID` `ADV-`/`TIER_` order.

## 3. Payment, Application & Infrastructure Hardening
- **Paystack Webhook Security**: HMAC-SHA512 verified before parsing; strict `GHS` currency and exact pesewa parity enforced on webhook AND synchronous verify endpoints; `record_transaction` uses `INSERT OR IGNORE`.
- **Cross-Product Guard**: `POST /api/advisor/verify` rejects non-advisory `ORD-` voucher references (`400`).
- **Live Mode Safety**: Switching to `DEMO_GENERATE` and calling `generate-demo` are blocked when live Paystack (`sk_live_`) is active.
- **SSRF Protection**: `AdmissionScraperEngine` disables blind auto-redirects and validates every redirect target with `SSRFValidator.validate_url()`.
- **Rate Limiting & Security Headers**: Thread-safe, auto-pruning `ClientRateLimiter`; CSP Level 3, HSTS preload, `X-Frame-Options: DENY`, `nosniff`, stripped server banners, SRI on Chart.js, `noindex, nofollow, noarchive` on admin.
- **XSS Prevention**: `escapeHtml()` in `advisor.js`, `textContent`/DOM APIs in `app.js` & `admin.js`, `data-copy-value` delegation replacing inline `onclick` string interpolation in `lookup.html`.

## 4. Residual Risks & Required Owner Actions (Honest Disclosure)
No system is claimed "100% secure." Known remaining items:
1. **FX-01 (Critical Manual Action)**: Rotate live Paystack secret key in Paystack Dashboard and purge historical `checker_platform/checker.db` blobs (`bb12bf7`, `87daa11`) from git history using `git filter-repo` before public repo distribution.
2. **Production Secrets**: Operator must set strong `ADMIN_PASSWORD`, `ADMIN_GATE_KEY`, `SESSION_SECRET`, `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_SECRET_KEY`, `TRUSTED_PROXIES`, `ALLOWED_ORIGINS`, and `COOKIE_SECURE=true` in hosting env vars.
3. **Single-Process Scaling**: SQLite WAL + in-memory `ClientRateLimiter` and `AdminSecurityManager` are ideal for a single web worker. Multi-worker/horizontal scaling requires moving rate limits/sessions to Redis and DB to PostgreSQL.
4. **CSP `'unsafe-inline'`**: Retained to avoid breaking legacy inline event attributes across templates; future migration can adopt CSP nonces.
5. **Advisory JSON Payload & `idempotency_records`**: Full JSON redaction of locked schools in `advisory.py` (currently guarded on server tier auth and hidden in UI) and scoping `idempotency_records` by client/path with scheduled expiry pruning are recommended next security iterations.
6. **Raw `advisory_telemetry` Table**: Unused dead table still exists in SQLite schema (`0` writes from Advisor); drop in a future approved destructive migration.
