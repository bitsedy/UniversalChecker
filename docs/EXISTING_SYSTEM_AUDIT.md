# Existing System Technical, Functional, UX & Security Audit

*Date: 2026-12-21 | Scope: `checker_platform/` (backend, SQLite DB, 6 services, 13 templates, `style.css`, `app.js`, deployment config)*

## Summary by Severity
| Severity | Count | Status |
| :--- | :---: | :--- |
| **Critical** | 12 | Targeted in Stages 2–5 (FX-01 git/Paystack rotation requires manual owner action) |
| **High** | 16 | Targeted in Stages 2–5 |
| **Medium** | 11 | Targeted in Stages 2–5 |
| **Low / Info** | 8 | Addressed where low-risk; residuals disclosed in `SECURITY_AND_PRIVACY.md` |

## 1. Critical Findings

| ID | Area / File & Lines | Evidence & Impact | Remediation |
| :--- | :--- | :--- | :--- |
| C-01 | `main.py:418-458`, `lookup.html:159,192` | `/lookup?q=<phone>` masks PINs but prints full `ORD-...` reference, allowing 2-click unmasked PIN theft via `/lookup?q=ORD-...`. | Mask `order_reference` on phone queries and hide `Copy PIN` on masked cards. *(Stage 2)* |
| C-02 | `main.py:906-916,1016-1026`, `database.py:207` | Setting `ADMIN_PASSWORD` env var still falls back to `db_password` (`ghana2026`) via `elif db_password:`. | Verify strictly against `ADMIN_PASSWORD` when set (`allow_auto_migrate=False`). *(Stage 4)* |
| C-03 | `main.py:809,818,997` | Valid gate token calls `AdminSecurityManager.unlock_ip()`, resetting brute-force lockouts on every attempt. | Remove `unlock_ip()` from gate/login paths; keep lockout active. *(Stage 4)* |
| C-04 | `main.py:2228-2240` | `POST /api/advisor/analyze` trusts client `req.tier` directly without `unlock_code`, allowing free Hero access. | Default `tier="FREE"`; upgrade only via valid paid `ADV-`/`TIER_` order (or dev-only test code). *(Stage 3)* |
| C-05 | `templates/advisor.html:2979-2986,3143-3182,3251` | Paystack popup callback references out-of-scope `isPolling`/`poller` (`ReferenceError`), leaks polling interval, and sandbox posts `PAYSTACK` blindly. | Promote poller state to module scope, clear on close/callback, require explicit sandbox button. *(Stage 3)* |
| C-06 | `templates/advisor.html:2595-2647` vs `advisory.py:1175-1197` | `#deficits_section` checks `has_bottlenecks` (backend sends `has_deficits` + `scenarios` + `remedial_guidance`). Section never renders. | Align frontend renderer to exact backend JSON schema. *(Stage 3)* |
| C-07 | `templates/advisor.html:2502,2556-2577` vs `advisory.py:1047-1060,1686` | Scholarship cards print literal `undefined` (`provider`, `funding_amount`, `criteria`); prerequisites print `undefined` (`prerequisite_deficit_reason`). | Map to `sponsor`, `coverage`, `requirements`, `match_tier`, `prerequisite_details`. *(Stage 3)* |
| C-08 | `main.py:1388,1873` vs `main.py:419` | Paystack `callback_url` sends `/lookup?ref=...`, but `/lookup` only reads `?q=...` — blank page on redirect return. | Accept both `q` and `ref` on `/lookup`, and emit `/lookup?q=...` in `callback_url`. *(Stages 2, 5)* |
| C-09 | `main.py:1714` | `background_tasks: BackgroundTasks = BackgroundTasks()` prevents FastAPI DI injection; SMS never dispatches on live status-check confirmation. | Use injected `background_tasks: BackgroundTasks`. *(Stage 5)* |
| C-10 | `templates/advisor.html:262-265,1415-1419` | `openExplorerDirectly()` silently checks the legal Act 843 consent box without user action. | Open `#form_explorer_container` directly without checking `#consent_checkbox`. *(Stage 3)* |
| C-11 | `style.css:1263-1285`, `templates/index.html:234-537` | Closed `#checkout_modal` uses only `opacity:0; pointer-events:none` — invisible fields stay in keyboard Tab order. | Add `visibility: hidden`, toggle `aria-hidden` + `inert`, trap focus, restore on close. *(Stage 2)* |
| C-12 | `static/js/app.js:1489-1504` | Auto-redirect overwrites `#redirect_countdown_box.innerHTML`, destroying countdown DOM for second purchases. | Toggle active vs complete child views instead of destructive `innerHTML`. *(Stage 2)* |

*(Additional Out-of-Band Critical Items from Prior Audit:)*
- **FX-01 (Manual Owner Action)**: Live Paystack secret key rotation & scrubbing historical `checker_platform/checker.db` blobs (`bb12bf7`, `87daa11`) with `git filter-repo`. Not executed inside automated commit loop.
- **Cross-Product Verify Guard (`main.py:2356-2422`)**: `POST /api/advisor/verify` accepts regular `ORD-` voucher orders and updates `orders.payment_status='PAID'` directly, bypassing `complete_voucher_sale()`. *(Fixed in Stage 5.)*
- **Note on `idempotency_records`, `seed_data`, and `advisory.py` JSON redaction**: Documented as residual architectural items in [`docs/SECURITY_AND_PRIVACY.md`](SECURITY_AND_PRIVACY.md) for follow-up hardening beyond this transformation cycle.

## 2. High Findings
- **H-01 Mobile Speed Index `8.0s`** (`base.html:97-98`, `style.css:153-255,522-534,616`, `advisor.html` 195KB, `admin.html:8`): Render-blocking Google Fonts CSS (`2,225ms`), `body::before` `blur(60px)`, universal `*::-webkit-scrollbar` (`2,520ms` Style & Layout), uncached inline JS/CSS monoliths, render-blocking Chart.js. *(Stages 2–4)*
- **H-02 Brand Split** (`base.html`, `index.html`, `advisor.html`, `about.html`, `faq.html`, `guides.html`, legal pages): Logo/footer say `AggreGate` while titles/legal/SMS say `CheckerPay Ghana`. *(Stage 2)*
- **H-03 CSS Syntax Error & Undefined Tokens** (`style.css:2056-2066`, `lookup.html`, `advisor.html`, `admin.html`, `app.js:1698`): Orphaned `}`, undefined `.btn-lookup`, `.card-badge-fast`, `.health-DEPLETED`, `--shadow-sm|md|xl`, `fadeScaleIn`; off-center orbital spinner (`transform-origin: 24px 24px` on `100×100` viewBox). *(Stages 2, 4)*
- **H-04 Duplicate `<meta name="robots">`** (`404.html:4`, `admin.html:6`, `admin_login.html:6`): Emits both `index, follow` and `noindex`. *(Stages 2, 4)*
- **H-05 WCAG AA Contrast Failures (13 pairs)**: `#10B981` on white (`2.54:1`), `#94A3B8` inactive stars (`2.56:1`), `#38BDF8`/`#F59E0B`/`#EF4444` admin health badges (`2.14–3.76:1`), `#FFFFFF` on `#16A34A` (`3.30:1`), `#D97706` on `#FFFBEB` (`3.07:1`), `#0284C7` on white (`4.10:1`), `#64748B` on `#F1F5F9` (`4.34:1`), `#DC2626` on `#FEF2F2` (`4.41:1`). *(Stages 2–4)*
- **H-06 Unmasked Secrets in Admin HTML** (`admin.html:46,633,637,666`): Raw `arkesel_api_key`, `mnotify_api_key`, `admin_gate_key`, and literal default password echoed in DOM. *(Stage 4)*
- **H-07 SSRF Redirect Bypass** (`services/scraper.py:762`): `follow_redirects=True` skips `SSRFValidator` on redirect targets. *(Stage 4)*
- **H-08 Blocking Sync `urllib` in `async def`** (`services/payment.py:184-354`, `main.py`): Stalls event loop up to 15s during Paystack API calls. *(Stage 5)*
- **H-09 `-POP` Verification Fallback Gap** (`main.py:1778-1786`): Only checks `-POP` when primary verify returns falsy `status`, missing failed/pending primary + paid `-POP`. *(Stage 5)*
- **H-10 Wrong Hardcoded Prices** (`faq.html:107` claims all cards `GH₵ 22.00`; `guides.html:90` claims CSSPS `12.00`). *(Stage 2)*
- **H-11 Admin Chart & Alert Defects** (`admin.html:797-803,983-985,1216-1356`): Fabricated `[5,2,1]` fallback chart, 2 permanently-zeroed advisor charts, unrendered `recent_orders`, 17 blocking `window.alert()` calls, silent background polling on expired session. *(Stage 4)*
- **H-12 Checkout Double-Confirm & Dead Expiry IDs** (`app.js:561,705-723,758-763`): Double `window.confirm()`, Cancel strands reservation, expiry targets non-existent `#momo_beacon_text`/`#btn_paystack_pay`. *(Stage 2)*
- **H-13 Unvalidated & Unaudited Admin Settings** (`main.py:1271,2035-2120`): `inventory_mode` defaults to `"BATCH"` (silent overwrite), unvalidated prices, `DEMO_GENERATE` allowed in live mode, credential updates not appended to audit ledger. *(Stage 4)*
- **H-14 Misleading Copy & Dark Patterns** (`advisor.html:1115,1120`, `index.html:66`, `about.html:12,129`): `"+GH₵ 3 vs Decoy"`, `"89% of Parents Choose This"`, `"Get Your Free Placement"`, `"Sub-Millisecond Mobile Money Processing"`. *(Stages 2, 3)*
- **H-15 Stored XSS Risk on Bulk Import `onclick`** (`lookup.html:211,219`): Inline `onclick="copyText('{{ ... }}')"`. Replaced with `data-copy-value` + delegation. *(Stage 2)*
- **H-16 Raw `innerHTML` Interpolation in Advisor** (`advisor.html`): Unescaped dynamic strings inserted into DOM. Replaced with `escapeHtml()`. *(Stage 3)*

## 3. Medium Findings
- `ClientRateLimiter` lacks thread lock and periodic pruning (`services/security.py:280-311`). *(Stage 5)*
- `record_transaction()` uses `INSERT OR REPLACE` instead of `INSERT OR IGNORE` (`services/payment.py:419`). *(Stage 5)*
- `GHANA_TELCO_PREFIXES` in `payment.py:21-25` missing `"025"` (MTN) and `"056"` (AT). *(Stage 5)*
- `submitOrder()` sends no `Idempotency-Key` header (`app.js:877`). *(Stage 5)*
- Duplicate 3-step explainer strip & duplicate `id="res_attestation_hash"` (`advisor.html:272,886,1295`). *(Stage 3)*
- 11 raw Unicode emojis used as functional icons (`advisor.html`). *(Stage 3)*
- External links missing `rel="noopener noreferrer"` (`lookup.html:226-234`, `index.html:530`, `app.js:1508`). *(Stage 2)*
- `.modal-close` shrinks to `38px` width at `<=640px`; `input[type="email"]` missing `16px` mobile font rule. *(Stage 2)*
- Incomplete `prefers-reduced-motion: reduce` (`style.css:3150-3156`). *(Stage 2)*
- ARIA gaps: index/advisor/admin tabs, heading skips (`lookup.html`, `admin.html`, `about.html`), `<label>` without `for`, star button `aria-pressed`, missing `<caption>`/`scope="col"`, `javascript:void(0)`. *(Stages 2–4)*
- Support WhatsApp setting missing on most routes; `404.html` passes unstripped `+` prefix. *(Stage 2)*

## 4. Low / Informational Findings
- `apple-touch-icon` points to horizontal `og-card.png`; unused SVG/PNG files in `static/img/`; payment logo aspect-ratio `width`/`height` mismatch. *(Stage 2)*
- Dead CSS (~700 lines) and dead JS (~200 lines). *(Stage 2)*
- Missing `X-Order-Token` in `CORSMiddleware` `allow_headers` (`main.py:174-183`). *(Stage 5)*
- Dead table `advisory_telemetry` and write-only `customer_feedback` (`database.py:150-174`). *(Documented; retained for schema/test compatibility.)*
- Positive verification: Zero public links to `/admin`; WAL `BEGIN IMMEDIATE` passes 25/50-thread concurrency tests; Act 843 zero-row-delta verified; Paystack inline JS lazy-loaded.
