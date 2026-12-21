# Product Blueprint — CheckerPay Ghana

## 1. Product Vision
A single, trustworthy, fast-loading Ghanaian digital utility where students, parents, and cafe attendants can **buy authentic result checkers in seconds** and **plan their next school step privately**.

## 2. Core Architecture Principles
- **Retain Proven Stack**: FastAPI + Jinja2 SSR + Vanilla JS (modular static assets) + SQLite WAL (`BEGIN IMMEDIATE`). Zero unnecessary frontend build tooling or heavy frameworks.
- **Strict Risk Separation**: Storefront/Inventory/Payments, Pathway Advisor (Act 843 RAM-only), and Provisioned Admin Operations remain clearly bounded.
- **Unified Brand**: **CheckerPay Ghana** everywhere (header, footer, metadata, legal, receipts, SMS).
- **Honest, Plain English**: No bureaucratic fintech jargon, no fake testimonials, no dark-pattern `"Decoy"` labels, no floating pill badges above headings, no top info bars above the navbar.

## 3. Design System Tokens
- **Palette**: White `#FFFFFF` canvas, Slate `#F8FAFC` subtle surface, Savannah Emerald `#0F766E` primary (`#115E59` hover, `#ECFDF5` tint), Obsidian `#0A0F1D` ink, Slate `#334155` / `#475569` secondary/muted, Crimson `#B91C1C` errors, Amber `#92400E` on `#FEF3C7` highlights.
- **Typography**: `Inter` (400, 600, 700, 800) async-loaded for UI/headings; `JetBrains Mono` (500, 700, `tabular-nums`) for voucher Serials, PINs, order references, and `GH₵` amounts.
- **Geometry & Motion**: 8pt spacing rhythm, `--radius-sm/md/lg/pill`, `--shadow-sm/md/card/hover/emerald/xl`, snappy transitions (`<=200ms`), full `prefers-reduced-motion` support, `>=44×44px` mobile touch targets.

## 4. Target Module Structure
```text
checker_platform/
├── main.py              # Routes, auth, middleware, DI
├── database.py          # SQLite WAL, atomic inventory locks, audit ledger
├── services/
│   ├── payment.py       # Paystack API + webhook HMAC + telco helpers
│   ├── dispatch.py      # SMS (Arkesel/mNotify/mock), WhatsApp, print formatting
│   ├── advisory.py      # RAM-only BECE/WASSCE evaluation (Act 843)
│   ├── scraper.py       # SSRF-guarded admissions benchmark sync
│   ├── analytics.py     # Zero-PII operational telemetry
│   └── security.py      # SSRFValidator, EphemeralMemoryVault, rate limiter, headers
├── static/
│   ├── css/             # style.css (shared), advisor.css
│   ├── js/              # app.js (shared), advisor.js, admin.js
│   └── img/             # Brand SVGs, favicon, og-card.png, compressed payment logos
└── templates/           # Clean SSR Jinja2 templates (shared base.html)
```
