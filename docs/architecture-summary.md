# Architecture Summary — CheckerPay Ghana / AggreGate Platform

*Last updated: December 2026. Authoritative architecture reference for development, compliance, and deployment.*

## 1. Two Products, One Unified Backend
The platform operates two distinct services with isolated risk profiles:

1. **Checker / Result Card Store** (`/`, `/lookup`, `/guides`, `/faq`):
   - Direct retail distribution for WAEC WASSCE, WAEC BECE, and CSSPS placement checker cards.
   - Atomic SQLite row-level locking (`BEGIN IMMEDIATE` in WAL mode) to guarantee zero double-sold cards.
   - Paystack Ghana settlement (`GHS` pesewa parity + HMAC-SHA512 webhooks) supporting MTN MoMo, Telecel Cash, AT Money, and Visa cards, paired with a sandbox simulator for offline testing.
   - Real-time carrier auto-detection on customer phone input, HMAC-signed `order_access_token` PIN protection during active polling, and a 10-minute hold reservation timer.
   - Dual-channel instant delivery: on-screen credential reveal, SMS dispatch with automatic PII/PIN log redaction, copy-ready WhatsApp text, and a 6-second countdown redirect to official portals (`ghana.waecdirect.org`, `eresults.waecgh.org`, `cssps.gov.gh`).

2. **Pathway Advisor** (`/advisor`):
   - Educational placement guidance and aggregate evaluation (GES CSSPS Senior High School + GTEC University cut-offs).
   - **Ghana Data Protection Act, 2012 (Act 843) Zero-Persistence Guarantee**: 100% ephemeral in-RAM calculation. Candidate grades, aggregates, programme choices, and index numbers are NEVER written to SQLite tables, logs, caches, sessions, or analytics events (`0` row delta across all database tables, verified by `test_act_843_zero_persistence_invariant`).
   - Outputs an in-memory printable Admissions Card (`@media print`), WhatsApp share summary, and NOV/DEC subject rewrite guidance.

---

## 2. Route Map & Security Boundaries

| Route | Purpose | Indexing & Security |
| :--- | :--- | :--- |
| `/` | Storefront & card selector (`#select-checker`) | Public, indexed, `WebSite` & `ItemList` Schema |
| `/lookup` | Self-service card retrieval by phone (masked PIN) or order reference | Public, indexed, clean query-stripped canonical |
| `/guides` | Official WAEC & CSSPS portal instructions and 12-digit index rule | Public, indexed, `HowTo` & `BreadcrumbList` Schema |
| `/faq` | Frequently asked questions, support contacts, and customer reviews | Public, indexed, `FAQPage` Schema |
| `/feedback` | Convenience alias scrolling to `#feedback-section` on `/faq` | Canonicalized to `/faq` |
| `/about` | Plain-English platform mission and statutory compliance summary | Public, indexed |
| `/terms` | Terms of service (Act 772, Act 1038) | Public, indexed |
| `/privacy` | Privacy policy & Act 843 zero-persistence declarations | Public, indexed |
| `/delivery-returns` | Digital instant delivery & defective card replacement policy | Public, indexed |
| `/advisor` | Ephemeral placement & pathway advisor | Public, indexed, gated on explicit Act 843 consent |
| `/robots.txt` / `/sitemap.xml` / `/llms.txt` | Search & AI discovery manifests (zero admin references) | Public |
| Provisioned Operations Surface | Merchant inventory, batch import, pricing, and audit ledger | **Provisioned-access only** (stealth `404`, `TRUSTED_PROXIES`-hardened IP check, `HttpOnly` session + `Origin` CSRF, `X-Robots-Tag: noindex`) |

---

## 3. Clean Light Design System (`.agent/rules/frontend-design.md`)
- **Visual Direction**: High-clarity, fast-loading light utility interface built for Ghanaian students, parents, and internet cafe attendants on mobile smartphones and desktop browsers.
- **Strict UI Simplicity Rules**:
  - Zero cylindrical floating pill badges above page `<h1>` or `<h2>` headings.
  - Zero top rectangular info/authority banner bars above the navbar.
  - Plain, friendly, everyday English across customer flows (`"Price per Card"`, clear carrier instructions, non-blocking inline banners with zero `window.alert()` popups).
- **Typography**:
  - `Inter`: Primary neo-grotesque typeface for all headings, labels, navigation, and body copy.
  - `JetBrains Mono`: Reserved strictly for voucher PINs, serial numbers, order references, and currency figures (`GH₵`).
- **Palette Tokens (`style.css`)**:
  - Canvas & Cards: Stark White `#FFFFFF` (`--bg-main`, `--bg-card`) and Subtle Slate `#F8FAFC` (`--bg-subtle`).
  - Brand Primary: Savannah Emerald `#0F766E` (`--brand-emerald`) with `#115E59` hover and `#ECFDF5` tint.
  - Typography Ink: Deep Obsidian `#0A0F1D` (`15.8:1`), Slate Secondary `#334155` (`7.3:1`), Muted Slate `#475569` (`5.4:1`).
  - WCAG AA Status Tokens: High-contrast Crimson `#B91C1C` (`6.47:1`), Amber Popular Badge (`#FEF3C7` / `#92400E`, `6.55:1`), Demand Badge (`#DCFCE7` / `#065F46`, `7.13:1`).
- **Performance & Accessibility Gates**:
  - `>= 44×44px` mobile touch targets, sequential `H1 -> H2 -> H3` hierarchy, explicit `<label for>` bindings, `role="dialog"` modals.
  - `GZipMiddleware` text compression, retina-compressed payment marks (`< 4 KB` each) with explicit `width`/`height`, and on-demand lazy loading of `js.paystack.co/v1/inline.js`.
