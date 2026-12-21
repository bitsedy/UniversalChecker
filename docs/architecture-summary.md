# Architecture Summary — Aggregate Ghana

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

## 3. Clean Light Design System (`docs/BRAND_GUIDELINES.md` & `.agent/rules/frontend-design.md`)
- **Unified Brand (v2026.21 — *The Converging Six & The Keystone Arch*)**: **Aggregate** (**Aggregate Ghana**, `aggregate.com.gh`) across the custom **Aggregate Keystone** logo system (`assets/brand/`), tailored loading button (`window.AggregateButton` / `.btn-agg-loading`), favicons, `site.webmanifest`, `og-card.png`, email receipt template, print PDF specimen, titles, legal pages, and Schema.org.
- **Strict UI Simplicity Rules**:
  - Zero cylindrical floating pill badges above page `<h1>` or `<h2>` headings.
  - Zero top rectangular info/authority banner bars above the navbar.
  - Plain, friendly, everyday English across customer flows (zero `"Decoy"`, `"Dossier"`, or fintech jargon; zero `window.alert()`/`window.confirm()` popups).
- **Typography**:
  - `Inter` (400, 500, 600, 700, 800, async-loaded): Primary typeface for wordmark, headings, labels, navigation, and body copy.
  - `JetBrains Mono` (500, 700, `tabular-nums`): Voucher PINs, serial numbers, order references, `GH₵` currency amounts, index digits, and admin KPI numerals.
- **Canonical Tokens (`static/css/tokens.css` synced from `assets/brand/colors/brand-tokens.css`)**:
  - Canvas & Surfaces: Stark White `#FFFFFF` (`--cp-canvas`) and Subtle Slate `#F8FAFC` (`--cp-surface-subtle`).
  - Brand Primary: Savannah Emerald `#0F766E` (`--cp-emerald`), Hover `#115E59`, Heritage Deep Teal `#0B4F4A`, Wash `#ECFDF5`.
  - Secondary & Accent: Deep Obsidian `#0A0F1D`, Operational Navy `#0F172A`, Sovereign Gold `#D97706` / Pip `#F59E0B` / Accessible Text `#92400E`.
  - WCAG AA/AAA Status Tokens: Success `#047857`, Warning `#92400E`, Error `#B91C1C`, Info `#0369A1`.
- **Visual Asset Ecosystem & Admin Separation**:
  - Public storefront integrates subtle Kente architectural grid (`aggregate-kente-grid.svg`), bespoke card visuals (`card-{wassce,bece,cssps}.svg`), unified 2px-stroke step/privacy/guide illustrations, 10-vs-12-digit index diagram, empty states, and lightweight WebP Ghanaian editorial photography (`< 42 KB` each) on `/about`.
  - Admin operations surface uses dedicated operational theme `static/css/admin.css` (Obsidian command bar, tabular KPI cards, unified brand Chart.js palette, accessible `aria-selected` tabs, branded empty states).
- **Performance & Accessibility Gates**:
  - `>= 44×44px` mobile touch targets, sequential `H1 -> H2 -> H3` hierarchy, full `prefers-reduced-motion`, modal `visibility: hidden` + `inert` + focus trapping, async Google Fonts, zero `body::before` blur blobs.
  - `GZipMiddleware` text compression, retina-compressed payment marks (`< 4 KB` each) with true aspect-ratio `width`/`height`, externalized `tokens.css`/`advisor.css`/`admin.css`/`advisor.js`/`admin.js`, and lazy-loaded `js.paystack.co/v1/inline.js`.
