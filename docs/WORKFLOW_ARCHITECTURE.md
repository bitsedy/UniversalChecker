# Operational Workflow Architecture — CheckerPay Ghana

Every core workflow defines Trigger, Inputs, Validation, Processing, Permissions, DB Ops, External Actions, Success, Failure, and Recovery:

## 1. Atomic Voucher Order & Reservation
- **Trigger**: `POST /api/orders/create` (`Idempotency-Key` header from checkout modal).
- **Inputs**: `category`, `quantity` (1–20), `customer_phone`, optional `customer_email`, `payment_method`.
- **Validation**: Ghana phone format (10-digit `0...` or `233...`), valid catalog category, stock availability.
- **Processing & DB Ops**: SQLite WAL `BEGIN IMMEDIATE` reservation (`UNSOLD` → `RESERVED`, server `reserved_at` timestamp, 10-min hold) + `orders` insert + HMAC `order_access_token` + Paystack charge/init (`asyncio.to_thread`).
- **Permissions**: Public (rate-limited 15/60s per IP).
- **Success**: Returns order, `order_access_token`, USSD steps, optional OTP flag.
- **Failure / Recovery**: Out of stock → 400; invalid phone → 400; abandoned checkout → background `expired_reservation_cleaner` runs every 60s to recycle expired `RESERVED` → `UNSOLD`.

## 2. Payment Verification, Webhook & SMS Fulfillment
- **Trigger**: Paystack `POST /api/webhooks/paystack`, client polling `GET /api/orders/{ref}/status`, or `POST /api/orders/verify`.
- **Validation**: Webhook checks HMAC-SHA512 (`X-Paystack-Signature`) before payload parsing; enforces `currency == "GHS"` and exact pesewa parity (`int(round(expected * 100)) == actual`). Status check tries primary ref then `-POP` fallback.
- **DB Ops**: Atomic `complete_voucher_sale()` (`RESERVED` → `SOLD`, order → `PAID`) + `record_transaction()` (`INSERT OR IGNORE`) + `append_audit_block()` (pseudonymous hashed phone actor).
- **External Actions**: FastAPI `BackgroundTasks` dispatches `DispatchManager.dispatch_sms()` (Arkesel → mNotify → redacted mock log fallback).
- **Failure / Recovery**: Failed/declined → `FAILED` status; SMS outage never fails purchase (`/lookup` & on-screen reveal always work).

## 3. Order Cancellation
- **Trigger**: `POST /api/orders/cancel` (inline modal confirmation — zero `window.confirm()`).
- **Permissions**: Requires matching HMAC `order_access_token` (403 if missing/invalid).
- **DB Ops**: Atomic `cancel_order()` releases `RESERVED` → `UNSOLD`, sets `CANCELLED` (rejects `PAID`).

## 4. Pathway Advisor Evaluation (Act 843 Zero-Persistence)
- **Trigger**: `POST /api/advisor/analyze`.
- **Validation**: Rejects `consent_given != true` with 400. Ignores client `req.tier`; grants paid tier only for verified `PAID` `ADV-`/`TIER_` order (or dev-only test code when not live).
- **Processing & DB Ops**: 100% ephemeral RAM calculation via `EphemeralMemoryVault` (`0` DB writes to any table).
- **Failure / Recovery**: Invalid exam type → 400; rate limit 25/60s → 429.

## 5. Admin Bulk Inventory Import & Settings Update
- **Trigger**: `POST /api/admin/inventory/bulk` and `POST /api/admin/settings`.
- **Permissions**: Stealth-404 gate + session cookie/Basic Auth + Origin/Referer CSRF check.
- **Validation**: Bulk CSV rejects malformed rows with line numbers (never silently skips). Settings validates prices (`0.50–5000.00`) and `inventory_mode` (`BATCH` / `DEMO_GENERATE`, blocking `DEMO_GENERATE` in live Paystack mode).
- **DB Ops & Audit**: Atomic bulk insert; settings written & all changes (including credential/gate/IP updates, without raw secret values) appended to `compliance_audit_ledger`.
