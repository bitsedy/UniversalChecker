# Brand Design System — CheckerPay Ghana

*Version 2026.20 | Canonical Source: `assets/brand/colors/brand-tokens.{css,json}` & `checker_platform/static/css/tokens.css`*

---

## 1. Color Architecture

All colors are WCAG 2.1 AA/AAA verified for outdoor smartphone readability in Ghana.

### Brand & Accent Palette

| Token | Name | HEX | RGB | CMYK (approx.) | Contrast vs White | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `--cp-emerald` | Savannah Emerald | `#0F766E` | `15, 118, 110` | `87, 0, 7, 54` | **5.43:1 (AA)** | Primary CTAs, brand mark, active nav/links |
| `--cp-emerald-hover` | Deep Forest Emerald | `#115E59` | `17, 94, 89` | `82, 0, 5, 63` | **7.45:1 (AAA)** | Button hover, pressed primary accents |
| `--cp-emerald-deep` | Heritage Deep Teal | `#0B4F4A` | `11, 79, 74` | `86, 0, 6, 69` | **9.35:1 (AAA)** | Card gradients, email headers, print headers |
| `--cp-emerald-bright` | Mint Signal | `#10B981` | `16, 185, 129` | `91, 0, 30, 27` | Icon/dot only | Status dots & dark-bg borders only |
| `--cp-emerald-on-dark` | Emerald Dark Highlight | `#34D399` | `52, 211, 153` | `75, 0, 27, 17` | Dark bg only | `"Pay"` wordmark & highlights on Obsidian |
| `--cp-emerald-tint` | Emerald Wash | `#ECFDF5` | `236, 253, 245` | `7, 0, 3, 1` | Surface | Soft callouts, PIN boxes, active tints |
| `--cp-emerald-border` | Emerald Hairline | `#A7F3D0` | `167, 243, 208` | `31, 0, 14, 5` | Border | Borders around emerald tint surfaces |
| `--cp-obsidian` | Deep Obsidian | `#0A0F1D` | `10, 15, 29` | `66, 48, 0, 89` | **18.9:1 (AAA)** | Primary ink, dark brand anchor, admin bar |
| `--cp-navy` | Operational Navy | `#0F172A` | `15, 23, 42` | `64, 45, 0, 84` | **17.8:1 (AAA)** | Admin surfaces & gradient stops |
| `--cp-gold` | Sovereign Gold | `#D97706` | `217, 119, 6` | `0, 45, 97, 15` | Graphic/border | Seal accent, CSSPS accents, chart series |
| `--cp-gold-bright` | Sovereign Gold Pip | `#F59E0B` | `245, 158, 11` | `0, 35, 96, 4` | Dark bg / pip | Top-right chamfer notch & dark CTAs |
| `--cp-gold-text` | Accessible Amber Ink | `#92400E` | `146, 64, 14` | `0, 56, 90, 43` | **6.9:1 (AA+)** | Gold text on white or `#FFFBEB` |
| `--cp-gold-tint` | Warm Cream Wash | `#FFFBEB` | `255, 251, 235` | `0, 2, 8, 0` | Surface | CSSPS notices & warning panels |
| `--cp-gold-border` | Warm Gold Hairline | `#FDE68A` | `253, 230, 138` | `0, 9, 45, 1` | Border | Borders on warning/gold surfaces |

### Neutrals & Semantic Status

- **Canvas & Surfaces**: `--cp-canvas: #FFFFFF`, `--cp-surface-subtle: #F8FAFC`, `--cp-surface-muted: #F1F5F9`
- **Borders**: `--cp-border-subtle: #E2E8F0`, `--cp-border-hover: #CBD5E1`, `--cp-border-strong: #94A3B8`
- **Typography Ink**: `--cp-ink-primary: #0A0F1D`, `--cp-ink-secondary: #334155`, `--cp-ink-muted: #475569`, `--cp-ink-dim: #64748B`
- **Success**: `#047857` text / `#ECFDF5` bg / `#A7F3D0` border
- **Warning**: `#92400E` text / `#FFFBEB` bg / `#FDE68A` border
- **Error**: `#B91C1C` text / `#FEF2F2` bg / `#FECACA` border
- **Info**: `#0369A1` text / `#F0F9FF` bg / `#BAE6FD` border

## 2. Typography System

Strictly **2 font families** (both licensed under **SIL Open Font License 1.1**, async-loaded via Google Fonts):

1. **`Inter`** (`400, 500, 600, 700, 800`): Wordmark, display headings, UI navigation, labels, buttons, body prose.
2. **`JetBrains Mono`** (`500, 700`, `font-variant-numeric: tabular-nums`): Voucher PINs, serial numbers, order references (`ORD-...`), `GH₵` prices, index number examples, countdown timers, and admin KPI numerals.

| Role | Size | Weight | Line Height | Tracking | Measure |
| :--- | :--- | :---: | :---: | :---: | :--- |
| Display Hero (`H1`) | `clamp(2rem, 5vw, 2.75rem)` | `800` | `1.15` | `-0.03em` | `20ch–30ch` |
| Page Heading (`H1`) | `clamp(1.85rem, 4vw, 2.5rem)` | `800` | `1.2` | `-0.025em` | `35ch` |
| Section Heading (`H2`) | `clamp(1.35rem, 2.6vw, 1.75rem)` | `800` | `1.25` | `-0.022em` | `45ch` |
| Card Title (`H3`) | `1.05rem–1.125rem` | `700–800` | `1.32` | `-0.015em` | — |
| Body | `0.9375rem–1rem` | `400` | `1.6` | `0` | Max `72ch` |
| Small / Helper | `0.8125rem–0.85rem` | `500` | `1.48` | `0` | — |
| Numeric / Code | `1rem–1.6rem` | `700` | `1.2` | `-0.02em` | `tabular-nums` |

## 3. Spacing, Grid & Structural Geometry

- **Base Grid**: Strict `4px / 8pt` rhythm (`4, 8, 12, 16, 20, 24, 32, 40, 48, 64px` via `--cp-space-*`).
- **Content Container**: Centered max-width container (`1200px` storefront/admin; `820px–960px` reading pages `/lookup`, `/guides`, `/faq`, `/about`, `/terms`, `/privacy`, `/delivery-returns`).
- **Border Radii**: `--cp-radius-xs: 6px`, `--cp-radius-sm: 8px`, `--cp-radius-md: 12px`, `--cp-radius-lg: 16px`, `--cp-radius-xl: 20px`, `--cp-radius-pill: 9999px`.
- **Nested Radius Rule**: `radius_inner = max(0, radius_outer - padding)`.
- **Touch Targets**: Minimum **`44px × 44px`** across all buttons, links, tabs, and inputs.
- **Shadows**: Clean neutral slate elevation (`--cp-shadow-xs` to `--cp-shadow-lg`), plus `--cp-shadow-brand` exclusively on primary emerald CTAs.

## 4. Motion & Interaction Physics

- **Easing**: Punchy ease-out `cubic-bezier(0.23, 1, 0.32, 1)` (`--cp-ease-out`). Zero sluggish `ease-in` curves.
- **Timing**: Fast feedback `140ms`, standard transitions `200ms`, modal transitions `300ms`.
- **Tactile Press**: `:active { transform: scale(0.97); }` on primary/secondary buttons, filter pills, and navigation actions.
- **Accessibility**: Full `prefers-reduced-motion: reduce` support disables non-essential motion/transforms.
