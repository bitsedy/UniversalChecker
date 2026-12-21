# User Journeys — CheckerPay Ghana

## Journey 1: Buying a Result Checker (First-Time & Returning Student)
```mermaid
sequenceDiagram
  actor U as Student / Parent
  participant UI as Storefront (/)
  participant API as FastAPI Backend
  participant DB as SQLite WAL
  participant PS as Paystack Ghana
  U->>UI: Select WASSCE / BECE / CSSPS card & Buy Now
  UI->>UI: Choose qty (clamped to stock) & enter 10-digit phone (auto-detect MTN/Telecel/AT)
  U->>UI: Click "Pay with Mobile Money"
  UI->>API: POST /api/orders/create (with Idempotency-Key)
  API->>DB: BEGIN IMMEDIATE reserve_vouchers (10m hold) + create_order
  API-->>UI: order_reference + order_access_token + USSD steps (or OTP step)
  opt First-Time Number OTP
    U->>UI: Enter 6-digit SMS code → POST /api/orders/submit-otp
  end
  API->>PS: Charge MoMo / Init Card (-POP)
  loop Poll every 3s (or Paystack webhook)
    UI->>API: GET /api/orders/{ref}/status (X-Order-Token)
    API->>PS: Verify order_ref (fallback order_ref-POP)
    API->>DB: complete_voucher_sale (RESERVED → SOLD)
  end
  API-->>UI: Unmasked Serial + PIN + Portal URL + Background SMS
  UI-->>U: Instant reveal + Copy + Print + WhatsApp + 6s countdown redirect
```
- **Failure / Recovery Paths**: Invalid phone → inline crimson error (no alert); out of stock → disabled button & inline message; payment declined/expired → inline retry/cancel releasing card; closed tab → `/lookup` recovery or SMS backup.

## Journey 2: Lost Voucher Recovery (`/lookup`)
- **By Order Reference (`?q=ORD-...` or `?ref=ORD-...`)**: Displays order details, unmasked Serial & PIN, copy buttons, print slip, and official portal launch button (`rel="noopener noreferrer"`).
- **By Phone Number (`?q=024...`)**: Displays matching orders with **masked PINs (`••••••••1234`) AND masked order references (`ORD-••••-1234`)** to block 2-click PIN theft, plus notice to use the Order Reference sent by SMS.
- **No Match**: Friendly empty state with links to Buy a Card (`/`), FAQs (`/faq`), and WhatsApp Help.

## Journey 3: Pathway Advisor (`/advisor`)
- **Browse Cut-Offs Only (Zero Consent Needed)**: Click **"Open Admissions & Cut-Offs Explorer"** → opens `#form_explorer_container` directly **without** checking the Act 843 consent checkbox.
- **Grade Evaluation (Consent Required)**: Check Act 843 Section 20 consent → pick BECE or WASSCE (or 1-click sample presets) → live aggregate updates in RAM → submit `POST /api/advisor/analyze` → honest verdict, reality checks, school match preview, scholarships, NOV/DEC grade fixer (WASSCE).
- **Optional Paid Unlock / Code Redemption**: Choose package (Basic / Competitive / Complete Plan) → MoMo/Card checkout (or sandbox button in non-live mode) → receives `ADV-...` unlock code (also redeemable manually via `"Already paid? Enter your Unlock Code"`).

## Journey 4: Provisioned Merchant Operator
- Access via private gate/IP allowlist → sign in with `HttpOnly` signed session cookie (30-min timeout, brute-force lockout) → view live analytics (Conversion Funnel, Revenue Timeline, Recent Transactions with masked phones, Merkle Audit Chain) → bulk-import validated CSV/PIN batches → configure pricing/settings (audited) → sync admission benchmarks → sign out.
