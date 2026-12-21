# Aggregate Ghana — Official Brand Guidelines

*Version 2026.21 | Single Reference Manual for Designers, Developers & Partners*

---

## 1. Identity Overview

**Aggregate** (**Aggregate Ghana**, `aggregate.com.gh`) is Ghana's direct, fast, and private platform for buying genuine **WAEC WASSCE**, **WAEC BECE**, and **CSSPS** result-checker cards and exploring SHS/university placement options with zero grade persistence (Ghana Act 843).

## 2. Logo Quick Reference

- **Mark**: **The Aggregate Keystone** — Savannah Emerald ascending pillar, Deep Obsidian portal pillar, Rising Sovereign Gold verified keystone check-bar.
- **Wordmark**: **`Aggregate`** (`Inter` ExtraBold `800`, `-0.038em` tracking). Secondary lockup adds `GHANA`.
- **Clearspace**: `1X` minimum around all sides.
- **Minimum Sizes**: `120px` wide (primary horizontal), `96px` (compact), `24px` (open mark), `16px` (`favicon.svg`).
- **Print**: Use `assets/brand/logos/aggregate-logo-print-sheet.pdf` and `voucher-slip-header.svg`.

See [LOGO_DESIGN_AND_USAGE.md](file:///c:/Projects/UniversalChecker/docs/LOGO_DESIGN_AND_USAGE.md) for the full asset table.

## 3. Colors, Typography & Motion

- **Colors**: `--agg-emerald` `#0F766E`, `--agg-emerald-deep` `#0B4F4A`, `--agg-obsidian` `#0A0F1D`, `--agg-gold` `#D97706` / `#F59E0B`, `#FFFFFF` / `#F8FAFC`.
- **Typography**: `Inter` (UI & headings) + `JetBrains Mono` (`tabular-nums`, codes/prices/KPIs).
- **Loading Button**: Use `window.AggregateButton.start(btn, 'Label...')`, `.succeed(btn, 'Verified')`, and `.reset(btn)` on async submit actions. See [BRAND_DESIGN_SYSTEM.md](file:///c:/Projects/UniversalChecker/docs/BRAND_DESIGN_SYSTEM.md).

## 4. UI Cleanliness & Accessibility Rules

1. Zero floating cylindrical pill badges above `<h1>` / `<h2>`.
2. Zero top rectangular info/authority banner bars above the navbar.
3. Plain, friendly Ghanaian English across customer flows.
4. `>= 44×44px` minimum touch targets and full `prefers-reduced-motion` support.
5. Admin surface uses dedicated Obsidian operational theme (`static/css/admin.css`) with zero public links to `/admin`.
