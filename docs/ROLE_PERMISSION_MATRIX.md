# Role & Permission Matrix — CheckerPay Ghana

All permissions are enforced **server-side** (never by frontend visibility alone).

| Resource / Action | Anonymous Visitor | Purchasing Customer (`X-Order-Token`) | Pathway Candidate (Act 843 Consent) | Provisioned Admin (Session/Basic + Stealth Gate) | Paystack System (HMAC-SHA512) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Browse `/`, `/guides`, `/faq`, `/about`, legal pages | Read | Read | Read | Read | — |
| Read `GET /api/catalog` (qualitative stock only) | Read | Read | Read | Read | — |
| Read `GET /api/admissions/live` (clamped `limit<=200`) | Read | Read | Read | Read | — |
| Submit `POST /api/feedback` (rate-limited 5/10m) | Create | Create | Create | Create | — |
| Create order `POST /api/orders/create` | Create | Create | Create | Create | — |
| View `/lookup?q=<phone>` (masked PIN + masked `ORD-`) | Read (Masked) | Read (Masked) | — | — | — |
| View `/lookup?q=<ORD-...>` or `?ref=<ORD-...>` | Read (Ref Holder) | Read | — | — | — |
| View `GET /api/orders/{ref}/status` unmasked PIN | Masked Only | Full PIN | — | — | — |
| Cancel order `POST /api/orders/cancel` | Denied (403) | Allowed | — | — | — |
| Run `POST /api/advisor/analyze` (FREE) | Denied (400 no consent) | — | Allowed (RAM-only) | — | — |
| Run `POST /api/advisor/analyze` (Paid `TIER_*`) | Denied | — | Only w/ paid `ADV-` code | — | — |
| Create/verify advisory order `/api/advisor/*` | Create (`ADV-` only) | — | Verify (`ADV-` only) | — | Fulfill via webhook |
| Fulfill `POST /api/webhooks/paystack` | Denied (400) | Denied (400) | Denied (400) | Denied (400) | Allowed (valid HMAC + GHS) |
| Access `/admin`, `/admin/login`, `/api/admin/*` | Stealth `404` | Stealth `404` | Stealth `404` | Full Ops (Auth + CSRF) | Stealth `404` |
| Bulk import, price/settings config, analytics, scraper | Stealth `404` | Stealth `404` | Stealth `404` | Allowed (Audited) | Stealth `404` |
