# Brand Design System — Aggregate Ghana

*Version 2026.21 | Canonical Source: `assets/brand/colors/brand-tokens.{css,json}` & `checker_platform/static/css/tokens.css`*

---

## 1. Color Architecture (`--agg-*` tokens, `--cp-*` aliases preserved)

| Token | Name | HEX | RGB | Contrast vs White | Role |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `--agg-emerald` | Savannah Emerald | `#0F766E` | `15, 118, 110` | **5.43:1 (AA)** | Left ascending pillar, primary CTAs, active links |
| `--agg-emerald-hover` | Deep Forest Emerald | `#115E59` | `17, 94, 89` | **7.45:1 (AAA)** | Hover & pressed primary surfaces |
| `--agg-emerald-deep` | Heritage Deep Teal | `#0B4F4A` | `11, 79, 74` | **9.35:1 (AAA)** | Emblem bg, loading button surface, print/email headers |
| `--agg-emerald-on-dark` | Mint Highlight | `#34D399` | `52, 211, 153` | Dark bg only | Accents & `GHANA` label on Obsidian |
| `--agg-emerald-tint` | Emerald Wash | `#ECFDF5` | `236, 253, 245` | Surface | PIN boxes, info callouts |
| `--agg-obsidian` | Deep Obsidian | `#0A0F1D` | `10, 15, 29` | **18.9:1 (AAA)** | Right portal pillar, primary ink, admin command bar |
| `--agg-gold` | Sovereign Gold | `#D97706` | `217, 119, 6` | Graphic/border | Rising Keystone check-bar, CSSPS accents |
| `--agg-gold-bright` | Gold Keystone Pip | `#F59E0B` | `245, 158, 11` | Dark bg / pip | Animated keystone in loading button & dark CTAs |
| `--agg-gold-text` | Accessible Amber Ink | `#92400E` | `146, 64, 14` | **6.9:1 (AA+)** | Gold copy on white/cream |
| Neutrals | White / Subtle / Muted / Border | `#FFFFFF` / `#F8FAFC` / `#F1F5F9` / `#E2E8F0` | — | — | Canvas, cards, hairlines |
| Status | Success / Warning / Error / Info | `#047857` / `#92400E` / `#B91C1C` / `#0369A1` | — | WCAG AA+ | Badges, notices, KPIs |

## 2. Typography

Strictly **2 font families** (SIL Open Font License 1.1, async Google Fonts):
- **`Inter`** (`400–800`): Wordmark, display headings, UI controls, body copy.
- **`JetBrains Mono`** (`500, 700`, `tabular-nums`): Voucher PINs, serial numbers, order references, `GH₵` currency amounts, index digits, admin KPIs.

## 3. Tailored Aggregate Loading Button (`style.css` + `window.AggregateButton`)

Built following `emil-design-eng` motion engineering principles:
- **Zero Layout Shift**: `window.AggregateButton.start(btn, loadingText)` measures and locks `btn.style.minWidth` before replacing content.
- **Bespoke Brand Spinner**: Inline `20×20` **Aggregate Keystone SVG** (`.agg-btn-spinner`) — left/right pillars pulse (`900ms`, staggered `140ms`) while the Sovereign Gold keystone bar lifts softly.
- **GPU-Only Diagonal Sheen**: `::after` overlay sweeps via `transform: translateX(-110% → 110%)` (`1.25s cubic-bezier(0.23, 1, 0.32, 1)`).
- **Blur + Opacity State Bridge**: `.agg-btn-inner` enters with subtle `filter: blur(1.5px)` → `0` over `160ms ease-out`.
- **Tactile Press & Verified State**: `:active { transform: scale(0.97) }`, hover lifted behind `@media (hover: hover) and (pointer: fine)`, `.btn-agg-success` green checkmark state, full `aria-busy="true"` & `prefers-reduced-motion: reduce` support.
- **Wired Flows**: Checkout (`submitOrder`), OTP verify (`submitOtpCode`), payment confirmation (`manualCheckPaymentStatus`), cancel (`executeCancelPayment`), Paystack verify (`verifyPaystackPayment`), `/lookup` form submit, `/admin/login` form submit, and Advisor grade analyze buttons (`advisor.js`).
