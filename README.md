# CheckerPay Ghana (`UniversalChecker`)

A modern, high-concurrency digital voucher reselling platform and zero-persistence educational pathway advisor built for Ghana (**WAEC WASSCE**, **WAEC BECE**, and **CSSPS Placement**).

## Products
1. **Result Checker Store (`/`, `/lookup`, `/guides`, `/faq`)**: Instant authentic WAEC WASSCE, WAEC BECE, and CSSPS voucher delivery on-screen and by SMS, powered by Paystack Ghana (MTN MoMo, Telecel Cash, AT Money, Visa/Mastercard) and atomic SQLite WAL-mode `BEGIN IMMEDIATE` inventory locking.
2. **Pathway Advisor (`/advisor`)**: Private, zero-persistence in-memory grade evaluation and SHS/University cut-off guidance compliant with Ghana's Data Protection Act, 2012 (Act 843).

## Quick Start
```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe run_server.py
```
- Storefront: `http://127.0.0.1:8000`
- Retrieve Voucher: `http://127.0.0.1:8000/lookup`
- Pathway Advisor: `http://127.0.0.1:8000/advisor`
- Portal Guides: `http://127.0.0.1:8000/guides`
- Health Check: `http://127.0.0.1:8000/health`

## Testing
```powershell
.\.venv\Scripts\python.exe -m compileall -q checker_platform
.\.venv\Scripts\python.exe -m pytest -v
```
See [`TESTS.md`](TESTS.md) for the mandatory Dual-Tier Testing Protocol.

## Documentation
- [`docs/PRODUCT_DISCOVERY.md`](docs/PRODUCT_DISCOVERY.md) — Purpose, market research, regulations
- [`docs/EXISTING_SYSTEM_AUDIT.md`](docs/EXISTING_SYSTEM_AUDIT.md) — Full technical/UX/security audit
- [`docs/PRODUCT_BLUEPRINT.md`](docs/PRODUCT_BLUEPRINT.md) — Architecture & design system blueprint
- [`docs/SITEMAP.md`](docs/SITEMAP.md) — Sitemap & navigation architecture
- [`docs/USER_JOURNEYS.md`](docs/USER_JOURNEYS.md) — User journeys & recovery paths
- [`docs/WORKFLOW_ARCHITECTURE.md`](docs/WORKFLOW_ARCHITECTURE.md) — 10-step internal workflows
- [`docs/ROLE_PERMISSION_MATRIX.md`](docs/ROLE_PERMISSION_MATRIX.md) — Server-enforced roles & permissions
- [`docs/TECHNICAL_ARCHITECTURE.md`](docs/TECHNICAL_ARCHITECTURE.md) — System & ER diagrams
- [`docs/SECURITY_AND_PRIVACY.md`](docs/SECURITY_AND_PRIVACY.md) — Act 843, OWASP controls, residual risks
- [`docs/OPERATIONS_RUNBOOK.md`](docs/OPERATIONS_RUNBOOK.md) — Env vars, backup/restore, deploy & troubleshooting
- [`docs/architecture-summary.md`](docs/architecture-summary.md) — Concise system architecture reference
