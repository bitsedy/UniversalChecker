# Architecture Summary — CheckerPay Ghana

*Last updated: 2026-12-21. Authoritative architecture reference for development, compliance, and deployment.*

## 1. Two Products, One Unified Backend
The platform operates two distinct services with isolated risk profiles:

1. **Checker / Result Card Store** (`/`, `/lookup`, `/guides`, `/faq`):
   - Direct retail distribution for WAEC WASSCE, WAEC BECE, and CSSPS placement checker cards.
   - Atomic SQLite row-level locking (`BEGIN IMMEDIATE` in WAL mode) to guarantee zero double-sold cards.
   - Paystack Ghana settlement (`GHS` pesewa parity + HMAC-SHA512 webhooks) supporting MTN MoMo, Telecel Cash, AT Money, and Visa cards, paired with a sandbox simulator for offline testing.
   - Real-time carrier auto-detection on customer phone input, HMAC-signed `order_access_token` PIN protection during active polling, `Idempotency-Key` checkout protection, `-POP` fallback status verification, and a 10-minute hold reservation timer.
   - Dual-channel instant delivery: on-screen credential reveal, SMS dispatch (`BackgroundTasks`) with automatic PII/PIN log redaction, copy-ready WhatsApp text, and a 6-second countdown redirect to official portals (`ghana.waecdirect.org`, `eresults.waecgh.org`, `cssps.gov.gh`).

2. **Pathway Advisor** (`/advisor`):
   - Educational placement guidance and aggregate evaluation (GES CSSPS Senior High School + GTEC University cut-offs).
   - **Ghana Data Protection Act, 2012 (Act 843) Zero-Persistence Guarantee**: 100% ephemeral in-RAM calculation. Candidate grades, aggregates, programme choices, and index numbers are NEVER written to SQLite tables, logs, caches, sessions, or analytics events (`0` row delta across all database tables, verified by `test_act_843_zero_persistence_invariant`).
   - Admissions & Cut-Offs Explorer is freely browsable without triggering grade-evaluation consent.
   - Server-enforced unlock verification (`POST /api/advisor/analyze` ignores client `req.tier` unless backed by a verified `PAID` `ADV-`/`TIER_` order).
   - Externalized cacheable assets: `static/css/advisor.css` and `static/js/advisor.js`.

---

## 2. Route Map & Security Boundaries

| Route | Purpose | Indexing & Security |
| :--- | :--- | :--- |
| `/` | Storefront, How It Works & card selector (`#select-checker`) | Public, indexed, `WebSite` & `ItemList` Schema |
| `/lookup` | Self-service card retrieval (`?q=` or `?ref=`; phone queries mask BOTH PIN & `order_reference`) | Public, indexed, clean query-stripped canonical |
| `/guides` | Official WAEC & CSSPS portal instructions (`ghana.waecdirect.org`, `eresults.waecgh.org`, `cssps.gov.gh`) | Public, indexed, `HowTo` & `BreadcrumbList` Schema |
| `/faq` | Live-priced FAQs, support contacts, and customer review form | Public, indexed, `FAQPage` Schema |
| `/feedback` | Convenience alias scrolling to `#feedback-section` on `/faq` | Canonicalized to `/faq` |
| `/about` | Plain-English platform mission and statutory compliance summary | Public, indexed |
| `/terms` | Terms of service (Act 772, Act 1038) | Public, indexed |
| `/privacy` | Privacy policy & Act 843 zero-persistence declarations | Public, indexed |
| `/delivery-returns` | Digital instant delivery & defective card replacement policy | Public, indexed |
| `/advisor` | Ephemeral placement & pathway advisor + public cut-offs explorer | Public, indexed, grade eval gated on Act 843 consent |
| `/robots.txt` / `/sitemap.xml` / `/llms.txt` | Search & AI discovery manifests (zero admin references) | Public |
| Provisioned Operations Surface | Merchant inventory, batch import, pricing, recent orders, analytics, audit ledger | **Provisioned-access only** (stealth `404`, strict `ADMIN_PASSWORD` env override, lockout preserved, `HttpOnly` session + `Origin` CSRF, `X-Robots-Tag: noindex`) |

---

## 3. Clean Light Design System (`.agent/rules/frontend-design.md`)
- **Unified Brand**: **CheckerPay Ghana** across logos, titles, metadata, receipts, legal pages, and Schema.org.
- **Strict UI Simplicity Rules**:
  - Zero cylindrical floating pill badges above page `<h1>` or `<h2>` headings.
  - Zero top rectangular info/authority banner bars above the navbar.
  - Plain, friendly, everyday English across customer flows (zero `"Decoy"`, `"Dossier"`, or fintech jargon; zero `window.alert()`/`window.confirm()` popups).
- **Typography**:
  - `Inter` (400, 600, 700, 800, async-loaded): Primary typeface for headings, labels, navigation, and body copy.
  - `JetBrains Mono` (500, 700, `tabular-nums`): Voucher PINs, serial numbers, order references, and `GH₵` currency amounts.
- **Palette Tokens (`style.css`)**:
  - Canvas & Cards: Stark White `#FFFFFF` (`--bg-main`, `--bg-card`) and Subtle Slate `#F8FAFC` (`--bg-subtle`).
  - Brand Primary: Savannah Emerald `#0F766E` (`--brand-emerald`) with `#115E59` hover and `#ECFDF5` tint.
  - Typography Ink: Deep Obsidian `#0A0F1D`, Slate Secondary `#334155`, Muted Slate `#475569`.
  - WCAG AA Status Tokens: Crimson `#B91C1C`, Amber `#92400E` on `#FEF3C7`, Emerald `#047857` / `#065F46`.
- **Performance & Accessibility Gates**:
  - `>= 44×44px` mobile touch targets, sequential `H1 -> H2 -> H3` hierarchy, full `prefers-reduced-motion`, modal `visibility: hidden` + `inert` + focus trapping, async Google Fonts, zero `body::before` blur blobs.
  - `GZipMiddleware` text compression, retina-compressed payment marks (`< 4 KB` each) with true aspect-ratio `width`/`height`, externalized `advisor.css`/`advisor.js`/`admin.js`, and lazy-loaded `js.paystack.co/v1/inline.js`.
