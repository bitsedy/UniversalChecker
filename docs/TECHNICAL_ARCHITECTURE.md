# Technical Architecture — CheckerPay Ghana

## System Overview
```mermaid
flowchart LR
  Client["Browser / Mobile (360px–1440px+)"] -->|HTTPS / GZip| App["FastAPI App (main.py)"]
  Paystack["Paystack Ghana"] -->|HMAC-SHA512 Webhook| App
  App -->|asyncio.to_thread| PaystackAPI["Paystack REST API"]
  App -->|BackgroundTasks| SMS["DispatchManager (Arkesel / mNotify / Mock)"]
  App -->|WAL BEGIN IMMEDIATE| DB[("SQLite (checker.db)")]
  App -->|RAM-only Zero-Persist| Adv["Pathway Advisor (advisory.py)"]
  App -->|SSRFValidator| Portals["GH Edu Portals (scraper.py)"]
```

## Entity-Relationship Diagram (SQLite WAL)
```mermaid
erDiagram
  orders ||--o{ transactions : "has"
  orders ||--o{ vouchers : "allocates (order_reference)"
  orders {
    int id PK
    string order_reference UK
    string category
    int quantity
    float unit_price
    float total_amount
    string customer_phone
    string payment_method
    string payment_status
  }
  vouchers {
    int id PK
    string category
    string serial_number UK
    string pin
    string status
    string order_reference
    timestamp reserved_at
    timestamp sold_at
  }
  transactions {
    int id PK
    string order_reference FK
    string provider
    string provider_reference UK
    float amount
    string currency
    string status
  }
  site_settings {
    string key PK
    string value
  }
  compliance_audit_ledger {
    int block_index PK
    string previous_block_hash
    string current_block_hash UK
    string action_type
    string actor
    string payload_digest
  }
  admission_benchmarks {
    int id PK
    string institution_code
    string programme_name
    int cutoff_aggregate
    string admission_status
  }
  idempotency_records {
    string idempotency_key PK
    string status
    int response_code
  }
  customer_feedback {
    int id PK
    int rating
    string category
    string message
  }
```

## Key Technical Decisions
- **Atomic Inventory Locking**: SQLite WAL mode with `BEGIN IMMEDIATE` transactions guarantees zero double-allocation under concurrent load (25/50-thread tested).
- **Zero-Persistence Advisor**: Grade inputs never leave RAM; verified by `test_act_843_zero_persistence_invariant` (`0` row delta across every table).
- **Async Non-Blocking Payment Calls**: Outbound `PaystackProvider` calls are offloaded with `asyncio.to_thread(...)` so slow telco gateways never stall FastAPI workers.
- **Asset Caching & Performance**: `advisor.css`, `advisor.js`, and `admin.js` are externalized into `/static/` with `immutable` long-term caching; Google Fonts loads asynchronously without blocking First Paint.
- **Security Headers & Compression**: `GZipMiddleware`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS, CSP Level 3, server-header stripping.
- **Logging & Observability**: Structured Python logging with automatic PIN/API-key/phone redaction (`DispatchManager._mask_phone_for_log`, `_redact_sms_for_log`, `_hash_customer_actor`), Merkle-chained `compliance_audit_ledger`, and `/health` integrity endpoint.
