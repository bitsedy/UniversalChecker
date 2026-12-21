# CheckerPay Ghana — Official Brand Guidelines

*Version 2026.20 | Single Reference Manual for Designers, Developers & Partners*

---

## 1. Who We Are

**CheckerPay Ghana** (`checkerpay.com.gh`) is Ghana's direct, fast, and private platform for buying genuine **WAEC WASSCE**, **WAEC BECE**, and **CSSPS** result-checker cards and exploring Senior High School and university placement options with zero grade persistence (Ghana Act 843).

## 2. Logo System Summary

- **Symbol**: **The CheckerPay Seal** — a notched voucher-credential tile with a 45° top-right chamfer, Sovereign Gold corner pip, and integrated `C`-checkmark ribbon.
- **Primary Lockup**: Horizontal Seal + `CheckerPay` (`checkerpay-logo-primary.svg` on light, `checkerpay-logo-dark.svg` on dark).
- **Secondary Lockup**: Includes `GHANA` micro-descriptor (`checkerpay-logo-secondary.svg`).
- **Compact & Stacked**: `checkerpay-logo-compact.svg` for mobile bars; `checkerpay-logo-stacked.svg` for square/social covers.
- **Monochrome**: `checkerpay-logo-mono-black.svg` / `mono-white.svg` use **true SVG `<mask>` knockouts** so they work cleanly on any solid surface or thermal receipt.
- **Clearspace**: Minimum `1X` padding around all sides (where `X` = height of `C` inside the Seal).
- **Minimum Sizes**: `120px` wide (horizontal primary), `96px` (compact), `16px × 16px` (`checkerpay-symbol-small-16.svg`).

See [LOGO_DESIGN_AND_USAGE.md](file:///c:/Projects/UniversalChecker/docs/LOGO_DESIGN_AND_USAGE.md) for full asset paths and prohibited uses.

## 3. Colors (Quick Reference)

- **Primary**: Savannah Emerald `#0F766E` (`--cp-emerald`) • Hover `#115E59` • Deep Teal `#0B4F4A`
- **Anchor Ink**: Deep Obsidian `#0A0F1D` (`--cp-obsidian`) • Navy `#0F172A`
- **Accent**: Sovereign Gold `#D97706` (graphic/border) • `#F59E0B` (notch/dark CTA) • `#92400E` (accessible text on light)
- **Surfaces**: White `#FFFFFF` • Subtle Slate `#F8FAFC` • Muted `#F1F5F9` • Border `#E2E8F0`
- **Status**: Success `#047857` / Warning `#92400E` / Error `#B91C1C` / Info `#0369A1`

Always include `checker_platform/static/css/tokens.css` before page stylesheets.

## 4. Typography

- **UI & Headings**: `Inter` (weights `400–800`, SIL OFL 1.1). Sentence case on labels; tight tracking (`-0.02em` to `-0.035em`) on headings.
- **Codes, Prices & Telemetry**: `JetBrains Mono` (weights `500, 700`, `tabular-nums`, SIL OFL 1.1). Always use for PINs, serial numbers, `ORD-...` refs, `GH₵` currency amounts, index digits, and KPI counters.

## 5. Iconography & Illustrations

- **Icons**: Unified `24×24` outline icons, **`stroke-width="2"`**, round caps/joins (`assets/icons/`). Never mix filled, 3D, or emoji icons into navigation, buttons, or dashboards.
- **Illustrations**: Flat editorial line-and-fill style using `#FFFFFF`, `#F8FAFC`, `#0F766E`, `#0A0F1D`, `#D97706`/`#F59E0B`, and `#ECFDF5` (`assets/images/illustrations/`).

## 6. Photography Direction

- **Subject**: Authentic Ghanaian students, parents, and educators in everyday study/home environments.
- **Lighting**: Bright, soft natural window daylight. Zero harsh studio neon or AI glow.
- **Color Harmony**: Clean whites, cool slates, warm natural wood, and subtle emerald accents matching `#0F766E`.
- **Technical**: `16:9` / `16:10` framing, exported as WebP (`1200px` wide, `< 65 KB`), always with `alt` text and explicit `width`/`height`.

## 7. Graphic Patterns & Motifs

- **`checkerpay-kente-grid.svg`**: Used subtly on the homepage hero shell (`background-size: 80px 80px`). Never place behind dense data tables or voucher PIN text.
- **45° Top-Right Gold Chamfer Accent**: Reserved as a deliberate signature on hero/CTA bands, product cards, and marketing templates.

## 8. Layout & UI Simplicity Rules

1. **Zero floating cylindrical pill badges above `<h1>` or `<h2>` headings.**
2. **Zero top rectangular info/authority banner bars above the navbar.**
3. **Plain, friendly Ghanaian English** across all customer touchpoints.
4. **`>= 44px × 44px` minimum touch targets** on mobile and desktop interactive controls.
5. **Storefront vs. Admin Separation**: Public pages use crisp white/emerald editorial hospitality; Admin operations uses an Obsidian command header (`admin.css`), tabular density, status dots, and clean brand-matched charts.

## 9. Marketing & Communication Templates

- **Social Link Previews**: `og-card-1200x630.png` (linked automatically via `og:image` / `twitter:image` in `base.html`).
- **Social Channels**: `instagram-square-1080x1080.png` (feeds), `whatsapp-status-1080x1920.png` (WhatsApp Status broadcasts on result-release mornings).
- **Bulk Schools/Cafés**: `storefront-promo-banner-1200x300.png` and `wassce-results-release-card.png`.
- **Email Receipts**: Use `assets/marketing/email/voucher-receipt-template.html` (responsive table-based inline CSS compatible with Gmail/Outlook/Apple Mail).
- **Print Receipts**: Use `voucher-slip-header.svg` via `@media print` for crisp ink-saving black-and-white voucher slips.
- **Commercial Printing**: Hand vendors `assets/brand/logos/checkerpay-logo-print-sheet.pdf`.
