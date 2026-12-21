# Operations Runbook — CheckerPay Ghana

## 1. Local Setup & Installation
```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
# Edit .env with local/test values (NEVER commit .env)
```

## 2. Environment Variables (Names Only — No Secret Values)
| Variable | Purpose | Required in Prod |
| :--- | :--- | :---: |
| `PORT` / `HOST` | Bind interface (default `0.0.0.0:8000`) | Yes |
| `CHECKER_DB_PATH` | SQLite path (e.g. `/var/data/checker.db` on Render disk) | Yes |
| `SESSION_SECRET` | Random 64-hex HMAC secret (`openssl rand -hex 32`) | Yes |
| `COOKIE_SECURE` | Set `true` behind HTTPS/TLS | Yes |
| `PAYSTACK_PUBLIC_KEY` / `PAYSTACK_SECRET_KEY` | Live Paystack keys | Yes |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | Provisioned operator credentials (overrides DB strictly) | Yes |
| `ADMIN_GATE_KEY` | Private perimeter gate token | Yes |
| `ADMIN_ALLOWED_IPS` / `TRUSTED_PROXIES` | Comma-separated IP allowlist & reverse-proxy IPs | Recommended |
| `ALLOWED_ORIGINS` | Allowed CORS/CSRF origins (https://your-domain) | Yes |
| `ARKESEL_API_KEY` / `MNOTIFY_API_KEY` / `SMS_SENDER_ID` | Ghanaian SMS gateway credentials | Recommended |
| `SUPPORT_PHONE` / `SUPPORT_WHATSAPP` | Dynamic footer/support desk contacts | Recommended |
| `PRICE_WASSCE` / `PRICE_BECE` / `PRICE_CSSPS` | Retail pricing in GH₵ | Optional |
| `PRICE_ADVISORY_BASIC` / `DECOY` / `HERO` | Advisor tier pricing in GH₵ | Optional |
| `INVENTORY_MODE` | `BATCH` (live) or `DEMO_GENERATE` (dev/demo only) | Yes (`BATCH`) |

## 3. Running Locally & Testing
```powershell
# Start server
.\.venv\Scripts\python.exe run_server.py

# Syntax check & automated test suite (Tier 1)
.\.venv\Scripts\python.exe -m compileall -q checker_platform
.\.venv\Scripts\python.exe -m pytest -v

# Security quick scan
.\.venv\Scripts\python.exe .agents\skills\007-security-audit\scripts\quick_scan.py --target checker_platform --output text
```

## 4. Database Backup & Recovery (SQLite WAL)
- **Online Safe Backup**:
  ```powershell
  .\.venv\Scripts\python.exe -c "import sqlite3; s=sqlite3.connect('checker_platform/checker.db'); d=sqlite3.connect('backup_checker.db'); s.backup(d); d.close(); s.close()"
  ```
- **Integrity Check**: `GET /health` reports `quick_check`, `foreign_key_violations`, and Merkle `audit_ledger` status.
- **Restore**: Stop server, replace `checker.db` (and remove stale `-wal`/`-shm` files), restart, verify `/health`.

## 5. Deployment Targets (Requires Explicit Authorization)
- **Render**: Blueprint [`render.yaml`](../render.yaml) mounts 1 GB persistent disk at `/var/data` (`CHECKER_DB_PATH=/var/data/checker.db`), requires `starter` plan.
- **Docker / Koyeb / Fly.io**: Use [`Dockerfile`](../Dockerfile) (non-root `appuser`, upgraded CA certificates, `/health` check).
- **Paystack Webhook URL**: `https://<YOUR-DOMAIN>/api/webhooks/paystack`.

## 6. Troubleshooting
- **SMS not arriving**: Confirm `ARKESEL_API_KEY` or `MNOTIFY_API_KEY` is set; check logs for `[SMS Gateway: ...]` warnings (PINs are redacted automatically).
- **Admin 404**: Access requires valid session, gate key, or IP in `ADMIN_ALLOWED_IPS` (remember `TRUSTED_PROXIES` behind Render/Nginx).
- **Admin 403 CSRF**: Add your exact HTTPS origin (`https://<domain>`) to `ALLOWED_ORIGINS`.
- **Stuck reservations**: Background `expired_reservation_cleaner` runs every 60s and recycles holds older than 10 minutes automatically.
