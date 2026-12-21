# Testing & QA Verification Report — CheckerPay Ghana

**Date:** 2026-12-21  
**Branch:** `audit/2026-11-30`  
**Environment:** Local (`http://127.0.0.1:8000`, stopped after verification) using an isolated temp copy of `checker_platform/checker.db` (`%TEMP%\uc_verify.db`, deleted after teardown). Repo database `checker_platform/checker.db` remained untouched.

---

## Tier 1 — Systematic Automated Tests

| Check | Command | Result |
| :--- | :--- | :--- |
| Python syntax compile | `.\.venv\Scripts\python.exe -m compileall -q checker_platform` | **PASS** (0 errors) |
| Full pytest suite | `.\.venv\Scripts\python.exe -m pytest -v --tb=short` | **PASS** — `143 passed, 2 warnings, 8 subtests passed` in `18.51s` (up from `129` baseline; +14 new security/regression tests, 0 failures) |
| JS syntax validation | `node --check` on `app.js`, `advisor.js`, `admin.js` | **PASS** (0 syntax errors across all 3 extracted bundles) |
| HTML `<div>` nesting audit | Python `HTMLParser` across all 13 templates in `checker_platform/templates/` | **PASS** (`div_delta = 0` on all 13 templates after Tier 2 fix) |
| Static security scan | `quick_scan.py --target checker_platform --output text` | **REVIEWED** — 85 findings in 35 files: `6 CRITICAL`, `73 HIGH`, `6 MEDIUM`, `0 LOW` (see breakdown below) |

> **Note on the 2 pytest warnings:** Both are upstream deprecation warnings inside `starlette.testclient` (`httpx` / `anyio.abc.BlockingPortal`) and do not originate from application code.

### New Tests Added (+14 over baseline)
- **Stage 2 (`test_pages.py`):**
  - `test_lookup_ref_param_and_phone_masks_order_reference` — verifies `?ref=` retrieval and phone-query masking of both PIN and `ORD-` reference (blocks 2-click IDOR).
  - `test_404_has_single_noindex_and_proper_title`
  - `test_faq_renders_dynamic_catalog_prices`
- **Stage 3 (`test_advisory.py`):**
  - `test_client_tier_spoof_without_unlock_code_stays_free` — client-supplied `tier="TIER_HERO"` without verified unlock code remains `FREE`.
  - `test_storefront_voucher_order_cannot_unlock_advisor` — `PAID` storefront `ORD-...` voucher reference cannot unlock Pathway Advisor tiers.
  - `test_advisor_page_extracted_assets_and_clean_copy` — confirms extracted `advisor.css`/`advisor.js`, unique `res_attestation_hash_top`/`_footer` IDs, unlock-code bar, and removal of manipulative hype copy.
- **Stage 4 (`test_security_audit.py`):**
  - `test_env_admin_password_override_rejects_db_default`
  - `test_gate_token_does_not_lift_bruteforce_lockout`
  - `test_admin_settings_rejects_invalid_prices_and_audits_without_secrets`
  - `test_scraper_blocks_ssrf_redirect_hop`
- **Stage 5 (`test_orders.py`):**
  - `test_advisor_verify_rejects_storefront_voucher_order`
  - `test_status_check_pop_fallback_and_sms_dispatch`
  - `test_ghana_telco_prefixes_and_immutable_record_transaction` (`025` MTN, `056` AT, `INSERT OR IGNORE`)
  - `test_client_rate_limiter_thread_safety_and_pruning`

### Security Scan Breakdown (`quick_scan.py`)
- **`6 CRITICAL` (`sql_string_format`):** Same pre-existing parameterized/PRAGMA queries in untouched `database.py` (lines 333, 1198) and `tests/test_advisory.py` (lines 670, 728, 738, 741). Atomic inventory-locking functions in `database.py` were intentionally untouched.
- **`73 HIGH` (`innerHTML_assignment` + 1 test token):** Pattern-based matches on template-literal DOM updates (now protected with `escapeHtml`/`adminEscapeHtml` in `advisor.js` and `admin.js`).
- **`6 MEDIUM`:** Pre-existing informational heuristics.

---

## Tier 2 — Live Host-Chrome Verification (`agent-browser`)

Verified against live `run_server.py` (`http://127.0.0.1:8000`) using host Chrome via `agent-browser` CLI across Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844` & `360×740`).

### Route & Viewport Matrix
| Route | Viewport | Overflow | Console Errors | Status |
| :--- | :---: | :---: | :---: | :---: |
| `/` (Storefront) | 1440×900, 768×1024, 390×844, 360×740 | `false` | `0` | **PASS** |
| `/lookup` | 1440×900, 390×844 | `false` | `0` | **PASS** |
| `/advisor` | 1440×900, 390×844 | `false` | `0` (post-fix) | **PASS** |
| `/guides` | 1440×900 | `false` | `0` | **PASS** |
| `/faq` | 1440×900 | `false` | `0` | **PASS** |
| `/feedback` | 1440×900 | `false` | `0` | **PASS** |
| `/about` | 1440×900 | `false` | `0` | **PASS** |
| `/terms` | 1440×900 | `false` | `0` | **PASS** |
| `/privacy` | 1440×900 | `false` | `0` | **PASS** |
| `/delivery-returns` | 1440×900 | `false` | `0` | **PASS** |
| `/nonexistent-404-check` | 1440×900 | `false` | `0` | **PASS** (404 page) |

### Interactive End-to-End Flows
- **Storefront Checkout Modal:** Opens cleanly, validates invalid phone number inline (`"Please enter a valid 10-digit Ghanaian mobile money number (e.g. 024 123 4567)."`), accurate payment logos and `GH₵` tabular formatting.
- **Pathway Advisor — Explorer Without Consent:** Clicking `"Open Admissions & Cut-Offs Explorer"` opens `#form_explorer_container` while keeping `#consent_checkbox.checked === false` (Act 843 compliant).
- **Pathway Advisor — WASSCE D7 Evaluation:** Renders `#results_section`, `#deficits_section`, and `#scholarships_section` with `hasUndefined: false`, `dupHash: 0`, and both `#res_attestation_hash_top` & `#res_attestation_hash_footer` populated.
- **Pathway Advisor — Paywall Modal:** Opens (`display: flex`) and dismisses via `Escape` (`display: none`) with `0` console errors after Tier 2 fix.
- **Admin Login & Dashboard:** Redirects to `/admin`, displays Order Conversion Funnel (`#chart_order_funnel`), Recent Transactions table (`#recent_orders_tbody`), honest `Zero-Retention` KPI 4, and zero literal `ghana2026` password leaks.
- **Admin Logout (`/admin/logout`):** Verified via `urllib` — returns HTTP `401` with `WWW-Authenticate: Basic realm='CheckerPay Admin (Logged Out)'`, light theme (`#f8fafc`), and `"Logged Out Successfully"`.

### Real Defects Caught & Fixed During Tier 2
1. **`ReferenceError: advisoryOtpInterval is not defined` in `advisor.js:1688`:** Restored `activeAdvisoryOrderData`, `advisoryOtpCountdown`, and `advisoryOtpInterval` module-level declarations in `checker_platform/static/js/advisor.js` and bumped cache-bust to `?v=2026.16`. Re-verified via `agent-browser` modal open/Escape close (`errs=`).
2. **Unclosed `.advisor-process-strip` & stray `</style>` fragment in `advisor.html`:** Caused `#results_section` to render as a narrow right-side flex column (`left: 981, width: 518` at `1440px`). Restored the closing `</div>` tags, closed `<div class="container">`, verified `div_delta = 0` across all 13 templates, and re-verified in Chrome (`left: 124, right: 1316, width: 1192, scrollX: 0`).

### Screenshots Captured (Artifact Directory)
Saved under `C:\Users\sedya\.gemini\antigravity\brain\5dd27e7f-ee2e-4a37-8f8e-824df9e09902\screenshots\`:
- `home_desktop.png` (1440×900)
- `home_mobile_390.png` (390×844)
- `lookup_desktop.png` (1440×900)
- `checkout_modal.png` (1440×900)
- `advisor_desktop.png` (1440×900)
- `advisor_mobile_390.png` (390×844)
- `advisor_wassce_1440.png` (1440×900, post-fix verified)
- `admin_dashboard.png` (1440×900)

---

## Residual Risks & Manual / Out-of-Band Items
- **FX-01 (Manual / Blocked — external authorization required):** Rotate the live Paystack secret key in the Paystack Dashboard and purge historical `checker.db` blobs (`bb12bf7`, `87daa11`) from git history using `git filter-repo`. Do not run history rewrites automatically.
- **C-8 (Residual Hardening):** `idempotency_records` caches responses globally without scoping by `request_path` / `request_digest` or enforcing TTL expiry. Tracked for follow-up.
- **Environment Secrets:** Ensure strong `ADMIN_PASSWORD`, `ADMIN_GATE_KEY`, and `ADMIN_SESSION_SECRET` are set in production hosting.
- **Browser Patch Note:** Local host Chrome used by `agent-browser` reported `156.0.8078.47` (behind `159.0.8154.112`). Consider updating the local browser.
