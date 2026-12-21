# Brand Asset Library — CheckerPay Ghana

*Version 2026.20 | Organized Source Archive (`assets/`) & Web Runtime Sync (`checker_platform/static/`)*

---

## 1. Directory Structure

```text
assets/
├── brand/
│   ├── logos/              # Primary, secondary, dark, stacked, compact, mono SVG/PNG/WebP + print PDF
│   ├── symbols/            # Standalone CheckerPay Seal (color, dark, mono knockout, small-16)
│   ├── favicon/            # favicon.svg, favicon.ico (16/32/48), 32/192/512 PNG, apple-touch-icon (180), manifest
│   ├── colors/             # brand-tokens.json (W3C), brand-tokens.css
│   ├── typography/         # typography-scale.json
│   ├── patterns/           # Kente architectural grid, Seal watermark, notched ledger divider
│   └── brand-guidelines/   # brand-overview-poster.png
├── images/
│   ├── products/           # card-wassce.svg, card-bece.svg, card-cssps.svg
│   ├── illustrations/      # 6 unified 2px-stroke illustrations (steps, advisor, privacy shield, 10v12 diagram)
│   └── photography/        # 2 editorial Ghanaian lifestyle photos (.jpg source + <42KB .webp web)
├── icons/
│   ├── navigation/         # home, compass, book-open, help-circle, info
│   ├── actions/            # search, shopping-cart, printer, copy, external-link, refresh
│   ├── status/             # shield-check, lock, check-circle, alert-triangle, x-circle, clock
│   └── categories/         # exam-card, graduation-cap
├── marketing/
│   ├── social-media/       # og-card-1200x630, instagram-square-1080x1080, whatsapp-status-1080x1920
│   ├── banners/            # storefront-promo-banner-1200x300
│   ├── campaigns/          # wassce-results-release-card (800x450)
│   └── email/              # email-header-600x160 + voucher-receipt-template.html
├── ui/
│   ├── empty-states/       # lookup-empty.svg, error-404.svg, admin-no-orders.svg
│   └── interface-graphics/ # smart-loader.svg, voucher-slip-header.svg
└── legacy-backup/
    └── static-img/         # Complete pre-rebrand backup of checker_platform/static/img/
```

## 2. Key Asset Inventory & Provenance

| Category | File(s) | Format / Resolution | Purpose | Source / License |
| :--- | :--- | :--- | :--- | :--- |
| **Logos** | `checkerpay-logo-{primary,secondary,dark,stacked,stacked-dark,compact,mono-black,mono-white}.svg` | Editable Vector SVG (+ `@2x` PNG/WebP) | Brand identity across web, mobile, dark, and print | Original CheckerPay v2026.20 |
| **Print Spec** | `assets/brand/logos/checkerpay-logo-print-sheet.pdf` | Vector A4 Landscape PDF (81 KB) | Vendor/print reference with CMYK & RGB swatches | Generated from master SVGs |
| **Favicons** | `favicon.svg`, `favicon.ico`, `favicon-32x32.png`, `192x192`, `512x512`, `apple-touch-icon.png` (`180×180`), `site.webmanifest` | SVG / Multi-ICO / PNG / JSON | Browser tabs, iOS/Android bookmarks, PWA manifest | Original CheckerPay v2026.20 |
| **Patterns** | `checkerpay-kente-grid.svg`, `checkerpay-seal-watermark.svg`, `checkerpay-ledger-divider.svg` | Vector SVG | Subtle hero grid, watermark, divider | Original CheckerPay v2026.20 |
| **Products** | `card-wassce.svg`, `card-bece.svg`, `card-cssps.svg` | Vector SVG (`360×92`, `< 2 KB` each) | Homepage product card visual headers | Original CheckerPay v2026.20 |
| **Illustrations** | `step-pick-exam.svg`, `step-momo-pay.svg`, `step-instant-pin.svg`, `pathway-advisor-visual.svg`, `privacy-shield-act843.svg`, `official-portals-guide.svg` | Vector SVG (unified 2px stroke) | How It Works, Advisor privacy, 10 vs 12 digit guide | Original CheckerPay v2026.20 |
| **Empty & UI** | `lookup-empty.svg`, `error-404.svg`, `admin-no-orders.svg`, `smart-loader.svg`, `voucher-slip-header.svg` | Vector SVG | Empty states, 404, orbital loader, print receipt header | Original CheckerPay v2026.20 |
| **Photography** | `ghana-student-mobile-results.{jpg,webp}`, `ghana-parent-student-planning.{jpg,webp}` | `1200×675` WebP (**35 KB** & **41 KB**) | `/about` editorial lifestyle framing | AI-generated original art-directed photography (commercial-safe, zero watermarks/logos) |
| **Icons (19)** | `assets/icons/{navigation,actions,status,categories}/*.svg` | `24×24` Vector SVG, `stroke-width="2"` | Unified Lucide-compatible icon kit | Original clean vector paths |
| **Marketing** | `og-card-1200x630`, `instagram-square-1080x1080`, `whatsapp-status-1080x1920`, `storefront-promo-banner-1200x300`, `wassce-results-release-card`, `email-header-600x160` | SVG + PNG | Social share previews, IG, WhatsApp Status, bulk promo, email header | Original CheckerPay v2026.20 |
| **Email** | `assets/marketing/email/voucher-receipt-template.html` | Table-based inline-CSS HTML | Transactional email receipt template | Original CheckerPay v2026.20 |
| **Payment Marks** | `checker_platform/static/img/payment_logos/{mtn,telecel,airteltigo,visa}.png` | PNG (`< 4 KB` each) | Official telco/card marks (retained intact) | Third-party carrier trademarks (informational acceptance display only) |

## 3. Web Runtime Sync Mapping

Production runtime files are synced from `assets/` into `checker_platform/static/`:
- `static/site.webmanifest` ← `assets/brand/favicon/site.webmanifest`
- `static/css/tokens.css` ← `assets/brand/colors/brand-tokens.css`
- `static/img/logo*.svg`, `icon-mark.svg`, `favicon.*`, `apple-touch-icon.png`, `og-card.png`, `smart-loader.svg`, `voucher-slip-header.svg`
- `static/img/products/`, `static/img/illustrations/`, `static/img/patterns/`, `static/img/photography/`

## 4. Verification Status

All **63 SVG files** under `assets/` passed strict XML parsing (`xml.etree.ElementTree`, `0` invalid files). Every generated PNG, WebP, ICO, and PDF was verified for non-zero size, target dimensions, and valid format headers.
