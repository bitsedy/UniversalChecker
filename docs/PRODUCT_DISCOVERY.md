# Product Discovery Report — CheckerPay Ghana (`UniversalChecker`)

*Date: 2026-12-21 | Status: Verified from repository evidence and current market research*

## 1. Product Purpose
Two distinct products sharing one FastAPI + SQLite backend (`checker_platform/`):
1. **Checker / Result Card Store** (`/`, `/lookup`, `/guides`, `/faq`, `/about`, `/terms`, `/privacy`, `/delivery-returns`): Instant retail distribution of authentic WAEC WASSCE, WAEC BECE, and CSSPS result-checker vouchers paid via MTN MoMo, Telecel Cash, AT Money, and Visa/Mastercard via Paystack Ghana.
2. **Pathway Advisor** (`/advisor`): Ephemeral, in-memory-only grade evaluation and placement guidance for BECE → CSSPS SHS (Categories A–E) and WASSCE → GTEC tertiary institutions, gated on explicit consent under Ghana's Data Protection Act, 2012 (Act 843).

*(Note: CTVET / NABPTEX technical results are collected directly from accredited technical institutes and are intentionally excluded from commercial sale.)*

## 2. Target Users
- **Students (JHS/SHS graduates)**: Need fast, mobile-first voucher purchases, copy-ready PINs, official portal links, and honest grade placement advice.
- **Parents & Guardians**: Need transparent GH₵ pricing, trusted MoMo prompts, SMS backups, and printable advisory slips.
- **Internet Cafe & School Attendants**: Need bulk quantities (up to 20 per order), reliable lost-card retrieval (`/lookup`), and clear 10-digit vs 12-digit index guidance.
- **Provisioned Merchant Operators**: Need live stock visibility, validated bulk PIN imports, pricing configuration, transaction oversight, and tamper-evident audit logs.

## 3. Core Problems Solved
1. **Voucher Burn**: Official WAEC cards allow max 3 checks and bind to the first index number; auto-scraping portals burn checks during outages. Model A (reseller gateway + redirect + portal guides) eliminates scraper burn.
2. **Double-Allocation Under Spike Traffic**: Atomic SQLite WAL-mode `BEGIN IMMEDIATE` reservation locking with 10-minute hold recycling prevents double-sold PINs.
3. **Roadside Scarcity & Price Gouging**: 24/7 digital delivery at regulated GH₵ pricing via Mobile Money.
4. **Dumsor / Session Loss**: On-screen reveal + SMS dispatch + WhatsApp share + `/lookup` self-service recovery + printable slip.
5. **10-Digit vs 12-Digit Index Errors**: Clear WAEC (10-digit) vs CSSPS (10-digit + 2-digit completion year) rules on `/guides`.
6. **Student Privacy Violations**: Zero-persistence in-memory evaluation under Act 843.
7. **Admission Cut-Off Opacity**: Live benchmark explorer + prerequisite deficit checks + NOV/DEC remedial planning.

## 4. Main Value Proposition
Instant, guaranteed-authentic WAEC and CSSPS result checkers delivered on screen and by SMS via any Ghanaian Mobile Money network, paired with honest, zero-retention placement guidance.

## 5. Existing Functionality & Important Deficiencies
- **Working strengths**: FastAPI + Jinja2 SSR, WAL `BEGIN IMMEDIATE` locking (25/50-thread tested), Paystack HMAC-SHA512 webhook verification with GHS pesewa parity, Act 843 zero-row-delta backend, stealth-404 admin surface, `GZipMiddleware`, compressed payment marks (`12.2 KB`).
- **Key deficiencies**: See [`docs/EXISTING_SYSTEM_AUDIT.md`](EXISTING_SYSTEM_AUDIT.md) — notably `/lookup` 2-click IDOR PIN exposure, admin `ADMIN_PASSWORD` fallback & gate lockout bypass, Advisor paywall `req.tier` trust & broken JS/API mappings (`#deficits_section`, scholarships, Paystack callback `ReferenceError`), `CheckerPay Ghana` vs `AggreGate` brand split, mobile Speed Index `8.0s`, WCAG AA contrast gaps, and hardcoded wrong FAQ/Guide prices.

## 6. Market & Competitor Findings (Verified Web Research)
| Segment | Examples | Key UX Benchmark | Gap / Opportunity |
| :--- | :--- | :--- | :--- |
| Official Portal | `ghana.waecdirect.org`, `cssps.gov.gh` | Canonical verification; VisaPay friction | Poor MoMo UX & no recovery/advisory |
| Web Resellers | ResultsChecker.com.gh, EvoucherGhana, SellePins, CheckResultGH, GHVouchers, Chekkly | <30s delivery, MTN/Telecel/AT support, Print/Txn recovery | Generic checkout, limited index-rule education, no advisor |
| USSD Aggregators | Hubtel-backed shortcodes (`*714*22#`, etc.) | Offline-friendly purchase | No rich placement guidance or visual recovery |
| Placement Tools | SHS Select, UniMatch, iQualify, My UniPlan | Aggregate calculators & cutoff matching | Disconnected from voucher purchase; varied privacy clarity |

- **Applicable Regulations**:
  - **Data Protection Act, 2012 (Act 843)**: Lawful processing, explicit consent (Sec. 20), minimality (Sec. 19), security safeguards (Sec. 28), breach notification (Sec. 31).
  - **Electronic Transactions Act, 2008 (Act 772)**: Electronic record retention, digital goods non-refundability once revealed (Sec. 38).
  - **Cybersecurity Act, 2020 (Act 1038)**: Anti-scraping, anti-tampering, payment integrity.

## 7. Recommended Product Direction
Retain the existing FastAPI + Jinja2 + SQLite WAL stack (zero framework churn). Fix all critical security, IDOR, auth, paywall, and broken-contract bugs first; unify the brand to **CheckerPay Ghana**; eliminate render-blocking fonts/CSS and extract `advisor.html` & `admin.html` monolith assets; enforce plain, friendly Ghanaian English; and harden payment/webhook/SSRF paths.

## 8. Assumptions Requiring Validation
1. **Production Paystack & SMS Credentials**: Live `PAYSTACK_SECRET_KEY`, `ARKESEL_API_KEY` / `MNOTIFY_API_KEY`, and persistent Render disk (`/var/data/checker.db`) must be provisioned by the owner before real transactions.
2. **Advisory Commercial Pricing**: Assumes current `TIER_BASIC` (GH₵ 6), `TIER_DECOY` (GH₵ 12), `TIER_HERO` (GH₵ 15) pricing remains desired; copy is rewritten honestly without dark-pattern `"Decoy"` labels.
3. **Domain Name**: Uses `request.base_url` with `checkerpay.com.gh` fallback pending custom domain binding.
