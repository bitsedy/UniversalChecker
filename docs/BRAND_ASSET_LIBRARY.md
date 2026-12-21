# Brand Asset Library — Aggregate Ghana

*Version 2026.21 | Organized Source Archive (`assets/`) & Runtime Sync (`checker_platform/static/`)*

---

## 1. Directory Structure

```text
assets/
├── brand/
│   ├── logos/              # aggregate-logo-{primary,secondary,dark,stacked,stacked-dark,compact,mono-black,mono-white}.svg + PNG/WebP + print PDF
│   ├── symbols/            # aggregate-symbol-{color,badge,dark,mono-black,mono-white,small-16}.svg + 256px PNGs
│   ├── favicon/            # favicon.svg, favicon.ico (16/32/48), 32/192/512 PNG, apple-touch-icon (180), site.webmanifest
│   ├── colors/             # brand-tokens.json (W3C), brand-tokens.css (--agg-* + --cp-* aliases)
│   ├── typography/         # typography-scale.json
│   ├── patterns/           # aggregate-kente-grid.svg, aggregate-keystone-watermark.svg, aggregate-ledger-divider.svg
│   └── brand-guidelines/   # brand-overview-poster.png
├── images/
│   ├── products/           # card-wassce.svg, card-bece.svg, card-cssps.svg (with Aggregate Keystone mark)
│   ├── illustrations/      # 6 unified 2px-stroke illustrations (steps, advisor, privacy shield, 10v12 diagram)
│   └── photography/        # 2 editorial Ghanaian lifestyle photos (.jpg source + <42KB .webp web)
├── icons/                  # 19 unified 24x24, 2px-stroke SVG icons
├── marketing/
│   ├── social-media/       # og-card-1200x630, instagram-square-1080x1080, whatsapp-status-1080x1920
│   ├── banners/            # storefront-promo-banner-1200x300
│   ├── campaigns/          # wassce-results-release-card (800x450)
│   └── email/              # email-header-600x160 + voucher-receipt-template.html
├── ui/
│   ├── empty-states/       # lookup-empty.svg, error-404.svg, admin-no-orders.svg
│   └── interface-graphics/ # smart-loader.svg (Aggregate Keystone orbital loader), voucher-slip-header.svg
└── legacy-backup/          # Preserved original static/img snapshot
```

## 2. Verification

All **64 SVGs** under `assets/` passed strict XML validation (`xml.etree.ElementTree`, `0` errors). Every PNG, WebP, ICO, and PDF (`aggregate-logo-print-sheet.pdf`, `65 KB`) was rendered via host Google Chrome headless + Pillow and verified for valid magic bytes and crisp dimensions.
