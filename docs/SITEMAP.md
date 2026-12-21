# Sitemap & Navigation Architecture — CheckerPay Ghana

## Public Sitemap (`sitemap.xml` & Navigation)
```mermaid
flowchart TD
  Home["/ (Storefront & Checkout)"] --> Lookup["/lookup (Retrieve My Voucher)"]
  Home --> Advisor["/advisor (Pathway Advisor)"]
  Home --> Guides["/guides (Portal Guides & Rules)"]
  Home --> FAQ["/faq (FAQs & Feedback)"]
  Home --> About["/about (About Us)"]
  FAQ --> Feedback["/feedback (Alias → /faq#feedback-section)"]
  Home --> Terms["/terms (Terms of Service)"]
  Home --> Privacy["/privacy (Privacy Policy — Act 843)"]
  Home --> Returns["/delivery-returns (Delivery & Returns)"]
  Lookup --> Official["External: ghana.waecdirect.org / eresults.waecgh.org / cssps.gov.gh"]
```

## Page Disposition & Navigation Mapping
| Route | Disposition | Primary Nav | Footer | Indexed |
| :--- | :--- | :---: | :---: | :---: |
| `/` | Improved (How It Works, honest CTAs, accessible modal) | Yes (`Home`) | Yes (`Buy Cards`) | Yes |
| `/advisor` | Transformed (static JS/CSS, fixed API contracts, honest tiers, free Explorer) | Yes (`Pathway Advisor`) | Yes | Yes |
| `/guides` | Improved (dynamic JSON-LD prices, BECE portal link, cross-links) | Yes (`Guides & Rules`) | Yes | Yes |
| `/faq` | Improved (live prices, accessible accordions/stars, feedback form) | Yes (`FAQs & Support`) | Yes | Yes |
| `/feedback` | Retained (canonicalized to `/faq`) | No | No | Canonical `/faq` |
| `/about` | Improved (plain English copy, heading fix) | Yes (`About Us`) | Yes | Yes |
| `/lookup` | Hardened (`?q=` & `?ref=`, IDOR ref masking, recovery links) | Yes (`Retrieve My Voucher`) | Yes | Yes |
| `/terms`, `/privacy`, `/delivery-returns` | Improved (linked cross-references, `mailto:`) | No | Yes | Yes |
| `404` | Improved (proper `<title>` + single `noindex`) | No | No | `noindex` |
| Provisioned Operations Surface | Hardened, **stealth 404** (zero public links or sitemap entries) | **Never** | **Never** | `noindex, nofollow` |

## Mobile Navigation (≤ 960px)
- Top row: Brand logo left + pinned **Retrieve Voucher** button right (`min-height: 44px`).
- Secondary row: Scrollable clean link track (`Home`, `Pathway Advisor`, `Guides & Rules`, `FAQs & Support`, `About Us`).
