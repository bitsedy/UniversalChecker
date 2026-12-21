# UniversalChecker / CheckerPay Ghana — Project Progress Log

## Architecture & Production Readiness Milestones
- **Core Voucher Storefront & Atomic SQLite Engine**: Implemented `BEGIN IMMEDIATE` WAL-mode voucher reservation, 10-minute hold recycling, `/lookup` self-service recovery, and category-specific portal countdown redirects.
- **Paystack Ghana Live Integration**: Wired direct Mobile Money (`MTN`, `Telecel`, `AT`) and Visa checkout, first-time phone OTP verification, and HMAC-SHA512 webhook settlement with idempotency locks.
- **Pathway Advisor (`/advisor`)**: Built GES CSSPS & GTEC university cut-off evaluation under Ghana Data Protection Act, 2012 (Act 843) consent gating.
- **Clean Light UI Redesign**: Unified typography on `Inter` + `JetBrains Mono`, removed floating pill badges and top bars above the navbar, and simplified copy for students, parents, and cafe attendants.

## Verdict Council Audit (`audit/2026-11-30`) — Stage 5 Execution Progress
- **FX-02 (`43c1904`)**: Removed persistent SQLite telemetry/audit writes from Pathway Advisor and enforced zero-row-delta Act 843 invariant tests.
- **FX-03 (`3d70380`)**: Added HMAC-signed `order_access_token` authorization on order status/cancel and applied `ClientRateLimiter` across public order, OTP, catalog, and admissions routes.
- **FX-04 (`5a41f3d`)**: Hardened `AdminSecurityManager.get_client_ip`, session fingerprinting, and stealth `404` gate against `X-Forwarded-For` loopback spoofing.
- **FX-05 (`a545265`)**: Enforced `GHS` currency and pesewa reconciliation across synchronous verification endpoints, skipped MoMo USSD push on `CARD` orders, and validated advisory checkout phone numbers.
- **FX-06 (`e7652e3`)**: Redacted voucher PINs and API keys in SMS logs, hashed customer phone actors in `compliance_audit_ledger`, and removed `table_counts` from public `GET /health`.
- **FX-07 (`e297097`)**: Rejected malformed bulk-import CSV rows with line numbers, added audit blocks for admin imports and price/mode updates, enforced `Origin` CSRF checks on cookie-authenticated admin mutations, and added Chart.js SRI + `noindex` directives.
- **FX-08 (`e744b15`)**: Compressed payment PNGs (`416 KB` -> `12.2 KB`), lazy-loaded Paystack inline JS on demand, added explicit modal logo dimensions, preconnected `fonts.gstatic.com`, and enabled `GZipMiddleware`.
- **FX-09 (`4d53529`)**: Replaced all customer-facing `window.alert()` popups with inline accessible banners, fixed `/faq` 5-star initial UI state using `<button>` elements, and added branded `404.html`.
- **FX-10 (`e590601`)**: Added explicit `<label for>` / `aria-label` bindings across 49 controls, raised badge/crimson/star/emblem contrast above WCAG AA `4.5:1`, fixed heading hierarchies, added modal `role="dialog"`, and enforced `44px` mobile touch targets.
- **FX-11 (`2e2f450`)**: Resolved `390px` `/lookup`, modal error-focus, and admin card-header clipping; updated `"Price per Card"` (`Inter`) and plain-English copy; purged `/admin` URL and default-password leaks from docs; and synchronized `docs/architecture-summary.md`.
- **FX-12 (`3f72b94`)**: Unique per-page meta/OG/Twitter descriptions (9 of 9 routes), query-stripped canonicals, `/feedback` canonicalized to `/faq`, `1200×630` `og-card.png`, and `image/x-icon` on `/favicon.ico`.
- **FX-13 (`1767f8f`)**: Moved `pytest` to `requirements-dev.txt`, deleted `static/loader-preview.html`, added Render persistent disk (`/var/data/checker.db`, requires paid `starter` plan), replaced `npm`/`tsc` rules with Python commands, and removed all 5 app test cookie deprecation warnings.

## Stage 6 Closing Summary (2026-12-01)
- **Executed**: FX-02 to FX-13 (12 items), all committed individually, `0` failed or reverted.
- **Halted (not executed)**: FX-01 (rotate live Paystack secret key + purge `checker.db` blobs from git history — must be done manually outside the commit loop), FX-14 (monolith split — Ethics veto).
- **Tests**: `122 passed / 7 warnings` → `129 passed / 2 warnings` (remaining 2 are upstream Starlette/AnyIO).

| Metric | Before | After |
| :--- | :---: | :---: |
| Lighthouse Mobile (Perf / A11y / BP / SEO) | 59 / 95 / 96 / 100 | 82 / 100 / 100 / 100 |
| Lighthouse Desktop (Perf / A11y / BP / SEO) | 93 / 95 / 96 / 100 | 96 / 100 / 100 / 100 |
| Mobile TBT / LCP / Speed Index | 1,090 ms / 3.2 s / 5.6 s | 0 ms / 2.9 s / 8.0 s |
| Payment PNGs | 416,013 B | 12,171 B |
| `/` HTML transfer | 47,596 B (no gzip) | 11,052 B (gzip) |
| Unlabeled controls / heading skips / low-contrast items | 49 / 6 / 20+ | 0 / 0 / 0 |
| Customer `window.alert()` calls | 20 | 0 |

## Open Follow-ups
1. **Rotate the live Paystack secret key** in the Paystack Dashboard and purge historical `checker.db` blobs (`bb12bf7`, `87daa11`) with `git filter-repo` (FX-01).
2. Investigate mobile Speed Index regression (`5.6 s` → `8.0 s`) — likely Google Fonts render path; consider self-hosting `Inter`.
3. Set strong `ADMIN_PASSWORD`, `ADMIN_GATE_KEY`, and `ADMIN_SESSION_SECRET` in production (code defaults still exist for local dev).
4. Scope `idempotency_records` by `request_path` / `request_digest` and add TTL expiry pruning (C-8).

## Master Product Transformation (2026-12-21) — Completed
- **Stage 1 (`35ad385`)**: Added `PRODUCT_DISCOVERY.md`, `EXISTING_SYSTEM_AUDIT.md`, `PRODUCT_BLUEPRINT.md`, `SITEMAP.md`, `USER_JOURNEYS.md`, `WORKFLOW_ARCHITECTURE.md`, `ROLE_PERMISSION_MATRIX.md`, `TECHNICAL_ARCHITECTURE.md`, `SECURITY_AND_PRIVACY.md`, `OPERATIONS_RUNBOOK.md`, and updated `README.md` / `docs/architecture-summary.md`.
- **Stage 2 (`6d6a570`)**: Fixed `/lookup` 2-click IDOR (masks both PIN & `ORD-` reference on phone queries, supports `?ref=`), unified branding to **CheckerPay Ghana**, async-loaded Google Fonts, removed render-blocking CSS/blur blobs, replaced fake testimonials with 3-step guide, added inline cancel confirmation and focus-trapped checkout modal, and fixed a11y/contrast across all public templates.
- **Stage 3 (`fa38eb1`)**: Enforced server-side Pathway Advisor tier paywall (ignores client `req.tier`, rejects `ORD-` voucher refs), extracted `advisor.css` & `advisor.js`, fixed `openExplorerDirectly()` consent bypass, fixed `deficits_section` / `scholarships_section` / `prerequisite_details` schema mismatches, eliminated locked-card school-name leak, added returning-buyer `ADV-...` unlock bar, and cleaned hype copy & emojis.
- **Stage 4 (`87c4604`)**: Enforced strict `ADMIN_PASSWORD` env override, removed `unlock_ip` lockout bypass on gate tokens, masked `arkesel_api_key` / `mnotify_api_key` / `admin_gate_key`, added price & live `DEMO_GENERATE` guards, reordered credential audit logging, blocked SSRF redirect hops in `AdmissionScraperEngine`, extracted `admin.js` (zero `window.alert()`, deferred Chart.js w/ SRI, Conversion Funnel + masked Recent Transactions table, Act 843 `Zero-Retention` KPI, 401/403 refresh pause), and restyled `/admin/logout` to light theme.
- **Stage 5 (`135edb5`)**: Fixed `api_check_order_status` `BackgroundTasks` DI so SMS fires, added `-POP` fallback when primary verify isn't `success`, switched `callback_url` to `?q=`, guarded `/api/advisor/verify` to `ADV-`/`TIER_` orders + SMS + audit, wrapped blocking `PaystackProvider` calls with `asyncio.to_thread`, added `X-Order-Token` to CORS `allow_headers`, added `025` (MTN) & `056` (AT) prefixes, switched `record_transaction` to `INSERT OR IGNORE`, sanitized upstream Paystack error messages, and added `threading.Lock()` + stale-key pruning to `ClientRateLimiter`.
- **Stage 6 (QA & Verification)**: Passed Tier 1 (`143 passed`, `compileall`, `node --check`, all 13 templates `div_delta = 0`) and Tier 2 live host-Chrome verification (`agent-browser` across Desktop/Tablet/Mobile + screenshots). Fixed 2 live defects caught during Tier 2 (`advisoryOtpInterval ReferenceError` in `advisor.js` and unclosed `.advisor-process-strip` / stray `</style>` fragment in `advisor.html`). See `docs/TESTING_AND_QA_REPORT.md`.
