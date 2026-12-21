# Logo Design and Usage — CheckerPay Ghana

*Version 2026.20 | Master Vector Specification: The CheckerPay Seal*

---

## 1. Logo Concept Evaluation

| Approach | Design Rationale | Advantages | Weaknesses | Status |
| :--- | :--- | :--- | :--- | :--- |
| **1. Wordmark Only** | Pure typographic `"CheckerPay"` | Simple, clean | Weak standalone favicon / app icon / social avatar | Rejected |
| **2. Legacy AggreGate `"A"` + Star** | Recycled geometric `A` with checkmark & sparkle | Existing file | Belongs to old name `"AggreGate"`; sparkle loses clarity below `24px`; visual confusion | Retired (backed up) |
| **3. The CheckerPay Seal (Notched Voucher + C-Check)** | Custom notched voucher-card silhouette with 45° top-right chamfer, Sovereign Gold corner pip, and continuous `C`-to-checkmark monogram stroke | Meaningful metaphor (credential + verification + payment), crisp at `16px` and `512px`, unmistakable even in 1-color knockout | Needs strict clearspace around the chamfered gold notch | **SELECTED** |

## 2. Symbol Anatomy (`100 × 100` Master Grid)

- **Notched Credential Tile**: Rounded square (`rx=16`) with a deliberate **45° top-right diagonal chamfer** (`M22,6 H66 L94,34 V78...`). Represents a physical WAEC/CSSPS scratch card transformed into a verified digital voucher.
- **Sovereign Gold Corner Pip**: Separated by a crisp negative-space channel (`M74,6 H84 A10,10 0 0 1 94,16 V26 Z`). Nod to Ghana's heritage and confirmed settlement; ensures the silhouette remains distinct even in monochrome knockout.
- **Integrated `C`-Checkmark Ribbon**: Continuous geometric arc (`C` for *CheckerPay / Credential*) sweeping directly into a verified checkmark whose upward stroke runs **parallel (45°) to the chamfered voucher notch** (`stroke-width="11"` on master; `"4.1"` on `32×32` small-size favicon).
- **Wordmark**: `Inter` ExtraBold (`800`), `-0.038em` tracking. **`Checker`** in `#0A0F1D` (light) / `#FFFFFF` (dark); **`Pay`** in `#0F766E` (light) / `#34D399` (dark).

## 3. Complete Logo Asset Matrix

All editable vector masters live in `assets/brand/logos/` and `assets/brand/symbols/`:

| Variant | Vector Source (SVG) | Raster Exports | Use Case |
| :--- | :--- | :--- | :--- |
| **Primary Horizontal (Light)** | `assets/brand/logos/checkerpay-logo-primary.svg` | `.png` (`496×104`), `.webp` | Navbar, light docs, storefront |
| **Secondary Formal (`GHANA`)** | `assets/brand/logos/checkerpay-logo-secondary.svg` | `.png` (`512×120`), `.webp` | Footer, legal/official headers, press |
| **Horizontal (Dark)** | `assets/brand/logos/checkerpay-logo-dark.svg` | `.png` (`496×104`), `.webp` | Dark banners, Obsidian surfaces |
| **Stacked (Light)** | `assets/brand/logos/checkerpay-logo-stacked.svg` | `.png` (`440×264`) | Square placements, social avatars, print covers |
| **Stacked (Dark)** | `assets/brand/logos/checkerpay-logo-stacked-dark.svg` | — | Dark square cards, splash screens |
| **Compact Horizontal** | `assets/brand/logos/checkerpay-logo-compact.svg` | `.png` (`368×72`) | Narrow mobile bars, tight toolbars |
| **Monochrome Black (Knockout)** | `assets/brand/logos/checkerpay-logo-mono-black.svg` | `.png` (`496×104`) | Thermal/laser print slips, faxes, stamps |
| **Monochrome White (Knockout)** | `assets/brand/logos/checkerpay-logo-mono-white.svg` | `.png` (`496×104`) | Any dark photo or solid emerald surface |
| **Standalone Seal (Color)** | `assets/brand/symbols/checkerpay-symbol-color.svg` | `256×256 .png` | Admin login emblem, app badges |
| **Standalone Seal (Dark)** | `assets/brand/symbols/checkerpay-symbol-dark.svg` | `256×256 .png` | Dark UI badges |
| **Standalone Seal (Mono Black/White)** | `assets/brand/symbols/checkerpay-symbol-mono-{black,white}.svg` | `256×256 .png` | True `<mask>` knockout stamps |
| **Small-Size Optimized Seal** | `assets/brand/symbols/checkerpay-symbol-small-16.svg` | `32×32 .png`, `favicon.ico` | Browser tabs (`16px–32px`) |
| **Favicon & App Icons** | `assets/brand/favicon/favicon.svg` | `favicon.ico` (16/32/48), `apple-touch-icon.png` (`180×180`), `192×192`, `512×512` | Browsers, iOS/Android home screens |
| **Print Specimen PDF** | `assets/brand/logos/checkerpay-logo-print-sheet.pdf` | Vector A4 Landscape PDF | Commercial printers & vendors |

## 4. Clearspace (Exclusion Zone) & Minimum Sizes

- **Clearspace**: Define unit `X` as the height of the capital `C` inside the CheckerPay Seal (approx. `0.4×` total mark height). Maintain a minimum free margin of **`1X`** on all four sides around every horizontal, stacked, or standalone logo.
- **Minimum Sizes**:
  - Primary horizontal logo: **`120px` wide** (digital) / **`30mm` wide** (print).
  - Compact horizontal logo: **`96px` wide** (digital).
  - Standalone Seal (standard): **`28px × 28px`**.
  - Small-size optimized Seal (`checkerpay-symbol-small-16.svg`): **`16px × 16px`**.

## 5. Incorrect Usage (Strictly Prohibited)

- **Do NOT** stretch, squash, or rotate the Seal or wordmark.
- **Do NOT** recolor the Sovereign Gold notch to red, purple, or neon green.
- **Do NOT** add drop shadows, outer glows, bevels, or 3D embossing to the Seal.
- **Do NOT** place the full-color light-background logo on dark or busy photographic backgrounds — use `checkerpay-logo-dark.svg` or `checkerpay-logo-mono-white.svg`.
- **Do NOT** re-introduce the retired legacy **AggreGate** `"A"` emblem anywhere in the application.
- **Do NOT** wrap the logo inside extra rectangular boxes or pill badges.
