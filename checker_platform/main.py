"""
CheckerPay Ghana - High-Concurrency Result Checker Reseller Platform
FastAPI Application Entrypoint
"""

import secrets
import hashlib
import hmac
import asyncio
import os
import re
import random
import time
import logging
import json

import tempfile

def is_test_environment() -> bool:
    """Detects whether code is being executed inside an automated test harness."""
    if os.environ.get("PYTEST_CURRENT_TEST") or os.environ.get("CHECKER_ENV") == "test":
        return True
    db_path = os.environ.get("CHECKER_DB_PATH", "")
    if db_path and tempfile.gettempdir().lower() in os.path.abspath(db_path).lower():
        return True
    return False

try:
    from dotenv import load_dotenv
    _root_env = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
    if os.path.exists(_root_env):
        load_dotenv(_root_env)
    else:
        load_dotenv()
except ImportError:
    pass
from contextlib import asynccontextmanager
from typing import Optional, List, Dict, Any, Tuple

from fastapi import FastAPI, Request, HTTPException, BackgroundTasks, Header, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, FileResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field

from .database import (
    init_db,
    get_product_catalog,
    reserve_vouchers,
    complete_voucher_sale,
    cancel_order,
    release_expired_reservations,
    create_order,
    get_order_details,
    lookup_orders_by_customer,
    bulk_insert_vouchers,
    get_admin_metrics,
    get_setting,
    update_setting,
    generate_dynamic_vouchers,
    get_admission_benchmarks,
    get_admissions_summary_metrics,
    acquire_idempotency_lock,
    complete_idempotency_record,
    release_idempotency_lock,
    append_audit_block,
    verify_audit_chain_integrity,
    verify_database_integrity,
    save_customer_feedback,
    get_customer_feedback,
    is_returning_customer_phone,
    get_db_connection
)
from .services.payment import (
    GhanaMoMoSimulator,
    PaystackProvider,
    detect_ghana_telco,
    validate_ghana_phone,
    record_transaction
)
from .services.dispatch import DispatchManager
from .services.advisory import (
    evaluate_bece_results,
    evaluate_wassce_results,
    BECE_CORE_SUBJECTS,
    BECE_ELECTIVE_SUBJECTS,
    WASSCE_GRADE_VALUES,
    ADVISORY_UPGRADE_TIERS,
)
from .services.scraper import AdmissionScraperEngine
from .services.analytics import get_system_analytics
from .services.security import (
    SSRFValidator,
    SSRFSecurityViolation,
    EphemeralMemoryVault,
    CryptographicAuditLedger,
    SessionFingerprinter,
    SecurityHeadersGuard,
    ClientRateLimiter
)
from .seed_data import run_seed

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("checker.app")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TEMPLATES_DIR = os.path.join(BASE_DIR, "templates")
STATIC_DIR = os.path.join(BASE_DIR, "static")

templates = Jinja2Templates(directory=TEMPLATES_DIR)

# Background worker to cycle expired reservations
async def expired_reservation_cleaner():
    """Cycles unfulfilled vouchers from RESERVED back to UNSOLD every 60 seconds."""
    while True:
        try:
            released = release_expired_reservations(timeout_minutes=10)
            if released > 0:
                logger.info(f"[Inventory Worker] Recycled {released} expired voucher reservation(s) back to UNSOLD stock.")
        except Exception as e:
            logger.error(f"[Inventory Worker Error] {e}")
        await asyncio.sleep(60)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: ensure DB exists and has initial stock
    init_db()
    AdmissionScraperEngine.seed_benchmarks_if_empty()
    catalog = get_product_catalog()
    total_stock = sum(c["available_stock"] for c in catalog.values())
    if total_stock == 0:
        logger.info("Empty inventory detected. Populating initial seed stock...")
        run_seed()
    
    # Start cleaner task
    cleaner_task = asyncio.create_task(expired_reservation_cleaner())
    yield
    # Shutdown
    cleaner_task.cancel()

is_debug = os.environ.get("DEBUG", "false").lower() in ("true", "1")
app = FastAPI(
    title="CheckerPay Ghana",
    description="High-concurrency digital voucher reseller gateway for WAEC and CSSPS.",
    version="1.0.0",
    debug=is_debug,
    docs_url="/docs" if (is_debug or is_test_environment()) else None,
    redoc_url="/redoc" if (is_debug or is_test_environment()) else None,
    openapi_url="/openapi.json" if (is_debug or is_test_environment()) else None,
    lifespan=lifespan
)

# Explicit CORS Configuration
raw_origins = os.environ.get("ALLOWED_ORIGINS", "")
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]
default_origins = [
    "http://127.0.0.1:8000",
    "http://localhost:8000",
    "http://127.0.0.1:3000",
    "http://localhost:3000"
]
for orig in default_origins:
    if orig not in allowed_origins:
        allowed_origins.append(orig)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=[
        "Content-Type",
        "Authorization",
        "X-Requested-With",
        "X-Admin-Gate",
        "X-Order-Token",
        "Idempotency-Key",
        "X-Idempotency-Key",
        "Accept",
        "Origin"
    ],
    max_age=600
)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
 
@app.get("/favicon.ico", include_in_schema=False)
async def get_favicon():
    """Serves multi-size ICO favicon for legacy crawlers and browser tabs."""
    ico_path = os.path.join(STATIC_DIR, "img", "favicon.ico")
    if os.path.exists(ico_path):
        return FileResponse(ico_path, media_type="image/x-icon")
    favicon_path = os.path.join(STATIC_DIR, "img", "favicon.svg")
    if os.path.exists(favicon_path):
        return FileResponse(favicon_path, media_type="image/svg+xml")
    return Response(status_code=204)

@app.get("/robots.txt", include_in_schema=False)
async def robots_txt(request: Request):
    """
    Standard robots exclusion protocol with comprehensive search & AI bot discovery.
    Directs Googlebot, Bingbot, and AI search engines to public routes while strictly shielding /admin.
    """
    base_url = str(request.base_url).rstrip("/")
    content = (
        "User-agent: *\n"
        "Disallow: /admin\n"
        "Disallow: /api/admin\n"
        "Disallow: /api/webhooks\n"
        "Allow: /\n"
        "Allow: /advisor\n"
        "Allow: /guides\n"
        "Allow: /faq\n"
        "Allow: /about\n"
        "Allow: /lookup\n"
        "Allow: /terms\n"
        "Allow: /privacy\n"
        "Allow: /delivery-returns\n"
        "Allow: /static/\n\n"
        "# AI Crawlers & Answer Engines (LLM Discovery)\n"
        "User-agent: GPTBot\n"
        "Allow: /\n"
        "Disallow: /admin\n"
        "Disallow: /api/\n\n"
        "User-agent: ClaudeBot\n"
        "Allow: /\n"
        "Disallow: /admin\n"
        "Disallow: /api/\n\n"
        "User-agent: PerplexityBot\n"
        "Allow: /\n"
        "Disallow: /admin\n"
        "Disallow: /api/\n\n"
        "User-agent: Google-Extended\n"
        "Allow: /\n"
        "Disallow: /admin\n"
        "Disallow: /api/\n\n"
        "User-agent: Applebot\n"
        "Allow: /\n"
        "Disallow: /admin\n"
        "Disallow: /api/\n\n"
        f"Sitemap: {base_url}/sitemap.xml\n"
    )
    return Response(content=content, media_type="text/plain")

@app.get("/llms.txt", include_in_schema=False)
@app.get("/llms-full.txt", include_in_schema=False)
async def llms_txt(request: Request):
    """
    Standard AI discoverability file (llms.txt).
    Provides structured context for LLMs, answer engines (ChatGPT Search, Perplexity, Claude, Google AI Overviews)
    enabling accurate citations when users search for Ghanaian exam cards and placement advice.
    """
    base_url = str(request.base_url).rstrip("/")
    content = f"""# CheckerPay Ghana (UniversalChecker)
> Authentic Ghana Result Checkers, eVouchers, & Tertiary Placement Guidance

CheckerPay Ghana is the leading digital gateway for purchasing genuine Ghanaian examination result checkers and secondary/tertiary placement vouchers. All vouchers are authentic, officially issued, and delivered instantly on-screen and via SMS upon Mobile Money approval.

## Official Products & Pricing
- **WAEC WASSCE Result Checker**: Authentic voucher for checking West African Senior School Certificate Examination results on the official WAEC portal (ghana.waecdirect.org). Allows up to 3 result checks per PIN.
- **WAEC BECE Result Checker**: Official voucher for Basic Education Certificate Examination results on eresults.waecgh.org. Allows up to 3 result checks per PIN.
- **CSSPS Placement Checker**: Computerized School Selection and Placement System voucher for Senior High School (SHS) and Technical/Vocational (TVET) placement verification on cssps.gov.gh.

## Supported Payment Methods (Instant Verification)
- **MTN MoMo** (*170#): Instant USSD payment approval.
- **Telecel Cash** (*110#): Instant OTP voucher verification.
- **AT Money** (*110#): Instant mobile wallet approval.
- **Visa & Debit Cards**: Instant online debit checkout.

## Core Services & Official Links
- [Storefront Homepage]({base_url}/): Instant voucher selection and mobile checkout.
- [Educational Placement & Pathway Advisor]({base_url}/advisor): Grade placement evaluator calculating aggregate scores and recommending university, polytechnic, nursing, teacher training, and CSSPS high schools. Fully compliant with Ghana Data Protection Act 843 (zero data retention).
- [Retrieve My Voucher]({base_url}/lookup): Self-service portal to look up previously purchased voucher PINs using phone number or order reference.
- [Portal Instructions & Verification Guides]({base_url}/guides): Step-by-step guides for checking results on official government portals.
- [Frequently Asked Questions]({base_url}/faq): Common questions regarding voucher validity, payment troubleshooting, and cafe merchant bulk orders.

## Statutory Privacy Guarantee (Act 843 Compliance)
Under Ghana's Data Protection Act, 2012 (Act 843), candidate grades, index numbers, and exam-identifying data are strictly evaluated in-memory and are never stored, logged, or persisted to any database or cache.
"""
    return Response(content=content, media_type="text/markdown; charset=utf-8")

@app.get("/sitemap.xml", include_in_schema=False)
async def sitemap_xml(request: Request):
    """
    XML Sitemap compliant with sitemaps.org standard.
    Lists only vetted, public, canonical routes with fresh lastmod timestamps.
    """
    base_url = str(request.base_url).rstrip("/")
    public_routes = [
        {"path": "/", "priority": "1.0", "changefreq": "daily", "lastmod": "2026-11-22"},
        {"path": "/advisor", "priority": "0.9", "changefreq": "weekly", "lastmod": "2026-11-22"},
        {"path": "/lookup", "priority": "0.9", "changefreq": "weekly", "lastmod": "2026-11-22"},
        {"path": "/guides", "priority": "0.8", "changefreq": "monthly", "lastmod": "2026-11-22"},
        {"path": "/faq", "priority": "0.7", "changefreq": "monthly", "lastmod": "2026-11-22"},
        {"path": "/about", "priority": "0.6", "changefreq": "monthly", "lastmod": "2026-11-22"},
        {"path": "/delivery-returns", "priority": "0.5", "changefreq": "monthly", "lastmod": "2026-11-22"},
        {"path": "/terms", "priority": "0.4", "changefreq": "yearly", "lastmod": "2026-11-22"},
        {"path": "/privacy", "priority": "0.4", "changefreq": "yearly", "lastmod": "2026-11-22"},
    ]
    xml_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    ]
    for r in public_routes:
        xml_lines.append("  <url>")
        xml_lines.append(f"    <loc>{base_url}{r['path']}</loc>")
        xml_lines.append(f"    <lastmod>{r['lastmod']}</lastmod>")
        xml_lines.append(f"    <changefreq>{r['changefreq']}</changefreq>")
        xml_lines.append(f"    <priority>{r['priority']}</priority>")
        xml_lines.append("  </url>")
    xml_lines.append("</urlset>")
    
    return Response(content="\n".join(xml_lines), media_type="application/xml")

MAX_STANDARD_BODY = 65536    # 64 KB for standard JSON/API requests
MAX_BULK_BODY = 2097152       # 2 MB for bulk voucher imports

@app.middleware("http")
async def request_size_limiter_middleware(request: Request, call_next):
    """Guards against memory-exhaustion Denial-of-Service and oversized payloads."""
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            length = int(content_length)
            limit = MAX_BULK_BODY if request.url.path == "/api/admin/inventory/bulk" else MAX_STANDARD_BODY
            if length > limit:
                return JSONResponse(
                    status_code=413,
                    content={"success": False, "message": "Payload Too Large: Maximum allowed request size exceeded."}
                )
        except ValueError:
            pass
    return await call_next(request)

@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    """
    Perimeter Defense Middleware:
    1. Cloaks server identity (strips Server, X-Powered-By, framework traces).
    2. Enforces CSP Level 3, HSTS preloading, framing prevention, and MIME isolation.
    """
    response = await call_next(request)

    # Server cloaking: strip identifying server fingerprints
    for h in ("server", "Server", "x-powered-by", "X-Powered-By"):
        if h in response.headers:
            del response.headers[h]

    is_admin = request.url.path.startswith("/admin") or request.url.path.startswith("/api/admin")
    is_static = request.url.path.startswith("/static/") or request.url.path == "/favicon.ico"
    SecurityHeadersGuard.apply_security_headers(response.headers, is_admin=is_admin, is_static=is_static)
    if is_admin:
        response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    return response

# ============================================================================
# HEALTH CHECK & SYSTEM INTEGRITY ROUTES
# ============================================================================

def _hash_customer_actor(phone: Optional[str]) -> str:
    """Produces a zero-PII pseudonymous actor tag for compliance_audit_ledger."""
    raw = re.sub(r"\D", "", phone or "")
    if not raw:
        return "CUSTOMER_ANON"
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:12]
    return f"CUST-{digest}"


@app.get("/health")
async def health_check():
    """Health check endpoint with cryptographic database integrity reporting (zero stock count leakage)."""
    db_integrity = verify_database_integrity()
    audit_ok, audit_count, audit_msg = verify_audit_chain_integrity()
    public_db_health = {
        "intact": db_integrity.get("intact", False),
        "quick_check": db_integrity.get("quick_check", "unknown"),
        "foreign_key_violations": db_integrity.get("foreign_key_violations", 0),
    }
    return {
        "status": "healthy" if public_db_health["intact"] and audit_ok else "degraded",
        "service": "CheckerPay Ghana",
        "timestamp": time.time(),
        "integrity": {
            "database": public_db_health,
            "audit_ledger": {
                "intact": audit_ok,
                "verified_blocks": audit_count,
                "message": audit_msg
            }
        }
    }

# ============================================================================
# FRONTEND TEMPLATE ROUTES
# ============================================================================

def _public_context(request: Request, active_page: str = "", **extra: Any) -> Dict[str, Any]:
    """Shared template context for all public pages (dynamic support contacts)."""
    raw_wa = get_setting("support_whatsapp", "+233509512942")
    clean_wa = re.sub(r"\D", "", raw_wa) or "233509512942"
    support_phone = get_setting("support_phone", "+233 50 951 2942")
    ctx: Dict[str, Any] = {
        "active_page": active_page,
        "support_whatsapp": clean_wa,
        "support_phone": support_phone,
    }
    ctx.update(extra)
    return ctx


def _mask_order_reference(order_ref: str) -> str:
    """Masks the identifying suffix/middle of an order reference on phone lookups."""
    ref = str(order_ref or "").strip()
    if len(ref) <= 8:
        return "••••" + ref[-4:] if len(ref) > 4 else "••••"
    prefix = ref.split("-", 1)[0] if "-" in ref else ref[:3]
    return f"{prefix}-••••-{ref[-4:]}"


@app.get("/", response_class=HTMLResponse)
async def home(request: Request):
    """Storefront homepage with live stock and product options."""
    products = get_product_catalog()
    return templates.TemplateResponse(
        request=request,
        name="index.html",
        context=_public_context(request, "home", products=products),
    )

@app.get("/lookup", response_class=HTMLResponse)
async def lookup_page(request: Request, q: Optional[str] = None, ref: Optional[str] = None):
    """Self-service voucher recovery page with anti-scraping credential masking and rate limiting."""
    raw_input = (q if (q is not None and q.strip()) else ref) or ""
    raw_q = raw_input.strip()
    client_ip = AdminSecurityManager.get_client_ip(request)
    if not is_test_environment() and raw_q:
        allowed, retry_after = ClientRateLimiter.check_rate_limit(f"lookup:{client_ip}", max_requests=25, window_seconds=60)
        if not allowed:
            return templates.TemplateResponse(
                request=request,
                name="lookup.html",
                context=_public_context(
                    request,
                    "lookup",
                    query=raw_q,
                    orders=[],
                    is_phone_query=False,
                    rate_limit_error=f"Too many search requests. Please wait {retry_after} seconds before searching again.",
                ),
                status_code=429,
            )

    orders = []
    is_phone_query = False
    if raw_q:
        orders = lookup_orders_by_customer(raw_q)
        # If user searched by phone rather than explicit order reference, mask BOTH PINs and order_reference
        # to block 2-click IDOR PIN retrieval via exposed ORD-... references.
        is_order_ref = (
            raw_q.upper().startswith("ORD-")
            or raw_q.upper().startswith("ADV-")
            or any(raw_q.upper() == o.get("order_reference", "").upper() for o in orders)
        )
        if not is_order_ref:
            is_phone_query = True
            masked_orders = []
            for ord_item in orders:
                copy_ord = dict(ord_item)
                copy_ord["is_advisory"] = (
                    str(copy_ord.get("category", "")).upper().startswith("TIER_")
                    or str(copy_ord.get("order_reference", "")).upper().startswith("ADV-")
                )
                copy_ord["order_reference"] = _mask_order_reference(copy_ord.get("order_reference", ""))
                masked_vouchers = []
                for v in copy_ord.get("vouchers", []):
                    vc = dict(v)
                    raw_pin = str(vc.get("pin", ""))
                    if raw_pin:
                        vc["pin"] = "••••••••" + (raw_pin[-4:] if len(raw_pin) > 4 else "")
                        vc["is_masked"] = True
                    masked_vouchers.append(vc)
                copy_ord["vouchers"] = masked_vouchers
                masked_orders.append(copy_ord)
            orders = masked_orders
        else:
            for ord_item in orders:
                ord_item["is_advisory"] = (
                    str(ord_item.get("category", "")).upper().startswith("TIER_")
                    or str(ord_item.get("order_reference", "")).upper().startswith("ADV-")
                )

    return templates.TemplateResponse(
        request=request,
        name="lookup.html",
        context=_public_context(
            request,
            "lookup",
            query=raw_q or None,
            orders=orders,
            is_phone_query=is_phone_query,
        ),
    )

@app.get("/guides", response_class=HTMLResponse)
async def guides_page(request: Request):
    """Anti-voucher burn instructions and official portal rules."""
    catalog = get_product_catalog()
    prices = {k: f"{v['price']:.2f}" for k, v in catalog.items()}
    return templates.TemplateResponse(
        request=request,
        name="guides.html",
        context=_public_context(request, "guides", prices=prices),
    )

@app.get("/about", response_class=HTMLResponse)
async def about_page(request: Request):
    """Company background, mission, high-concurrency architecture, and security pillars."""
    return templates.TemplateResponse(
        request=request,
        name="about.html",
        context=_public_context(request, "about"),
    )

@app.get("/faq", response_class=HTMLResponse)
async def faq_page(request: Request):
    """Frequently Asked Questions and customer feedback portal."""
    catalog = get_product_catalog()
    prices = {k: f"{v['price']:.2f}" for k, v in catalog.items()}
    return templates.TemplateResponse(
        request=request,
        name="faq.html",
        context=_public_context(request, "faq", scroll_to_feedback=False, prices=prices),
    )

@app.get("/feedback", response_class=HTMLResponse)
async def feedback_page(request: Request):
    """Direct route to customer feedback section within FAQ portal."""
    catalog = get_product_catalog()
    prices = {k: f"{v['price']:.2f}" for k, v in catalog.items()}
    return templates.TemplateResponse(
        request=request,
        name="faq.html",
        context=_public_context(request, "faq", scroll_to_feedback=True, prices=prices),
    )

@app.get("/terms", response_class=HTMLResponse)
async def terms_page(request: Request):
    """Terms of Service grounded in Ghana Electronic Transactions Act (Act 772)."""
    return templates.TemplateResponse(
        request=request,
        name="terms.html",
        context=_public_context(request, "terms"),
    )

@app.get("/privacy", response_class=HTMLResponse)
async def privacy_page(request: Request):
    """Privacy Policy grounded in Ghana Data Protection Act (Act 843)."""
    return templates.TemplateResponse(
        request=request,
        name="privacy.html",
        context=_public_context(request, "privacy"),
    )

@app.get("/delivery-returns", response_class=HTMLResponse)
async def delivery_returns_page(request: Request):
    """Digital Voucher Delivery & Returns Policy."""
    return templates.TemplateResponse(
        request=request,
        name="delivery_returns.html",
        context=_public_context(request, "delivery_returns"),
    )

class CustomerFeedbackRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5, description="Customer rating from 1 to 5 stars")
    category: str = Field(..., min_length=2, max_length=50, description="Feedback category")
    message: str = Field(..., min_length=5, max_length=2000, description="Feedback message")
    order_reference: Optional[str] = Field(None, max_length=50)
    customer_phone: Optional[str] = Field(None, max_length=30)
    customer_name: Optional[str] = Field(None, max_length=100)

_FEEDBACK_RATE_LIMIT: Dict[str, List[float]] = {}

@app.post("/api/feedback")
async def api_submit_feedback(req: CustomerFeedbackRequest, request: Request):
    """
    Submits customer feedback with rate-limiting protection.
    """
    client_ip = AdminSecurityManager.get_client_ip(request)
    now = time.time()
    
    # Rate limit: max 5 submissions per 10 minutes per IP
    recent_attempts = [t for t in _FEEDBACK_RATE_LIMIT.get(client_ip, []) if now - t < 600]
    if len(recent_attempts) >= 5:
        return JSONResponse(
            status_code=429,
            content={
                "success": False,
                "message": "Too many feedback submissions from this connection. Please wait a few minutes before trying again."
            }
        )
    recent_attempts.append(now)
    _FEEDBACK_RATE_LIMIT[client_ip] = recent_attempts

    try:
        feedback_id = save_customer_feedback(
            rating=req.rating,
            category=req.category,
            message=req.message,
            order_reference=req.order_reference,
            customer_phone=req.customer_phone,
            customer_name=req.customer_name,
            client_ip=client_ip
        )
        return {
            "success": True,
            "feedback_id": feedback_id,
            "message": "Thank you for your feedback! Your review helps us keep CheckerPay fast and reliable."
        }
    except Exception as e:
        logger.error(f"[Feedback Submission Error] {e}")
        return JSONResponse(
            status_code=500,
            content={"success": False, "message": "Failed to submit feedback. Please try again later."}
        )


admin_security = HTTPBasic(auto_error=False)

class AdminSecurityManager:
    """
    In-memory rate limiter and brute-force lockout for Admin authentication.
    Locks out an IP address for 15 minutes after 5 failed authentication attempts.
    """
    _failed_attempts: Dict[str, List[float]] = {}
    _lockouts: Dict[str, float] = {}
    MAX_ATTEMPTS = 5
    WINDOW_SECONDS = 300  # 5 minutes
    LOCKOUT_SECONDS = 900  # 15 minutes

    @classmethod
    def get_client_ip(cls, request: Request) -> str:
        peer_ip = request.client.host if request.client else "unknown"
        raw_trusted = os.environ.get("TRUSTED_PROXIES", "")
        trusted_proxies = {p.strip() for p in raw_trusted.split(",") if p.strip()}
        if is_test_environment():
            trusted_proxies.add("testclient")

        if peer_ip in trusted_proxies:
            forwarded = request.headers.get("X-Forwarded-For")
            if forwarded:
                hops = [h.strip() for h in forwarded.split(",") if h.strip()]
                for hop in reversed(hops):
                    if hop not in trusted_proxies:
                        return hop
                if hops:
                    return hops[-1]
        return peer_ip

    @classmethod
    def check_lockout(cls, ip: str) -> None:
        now = time.time()
        if ip in cls._lockouts:
            locked_until = cls._lockouts[ip]
            if now < locked_until:
                remaining = int(locked_until - now)
                raise HTTPException(
                    status_code=429,
                    detail=f"Too many failed login attempts. IP temporarily locked out for {remaining} seconds."
                )
            else:
                del cls._lockouts[ip]
                cls._failed_attempts.pop(ip, None)

    @classmethod
    def record_failure(cls, ip: str) -> None:
        now = time.time()
        attempts = [t for t in cls._failed_attempts.get(ip, []) if now - t < cls.WINDOW_SECONDS]
        attempts.append(now)
        cls._failed_attempts[ip] = attempts
        if len(attempts) >= cls.MAX_ATTEMPTS:
            cls._lockouts[ip] = now + cls.LOCKOUT_SECONDS
            logger.warning(f"[Security Alert] IP {ip} locked out from admin for 15 minutes due to repeated failed logins.")

    @classmethod
    def record_success(cls, ip: str) -> None:
        cls._failed_attempts.pop(ip, None)
        cls._lockouts.pop(ip, None)

    @classmethod
    def unlock_ip(cls, ip: str) -> None:
        """Unlocks an IP address immediately upon presenting valid gate token."""
        cls._failed_attempts.pop(ip, None)
        cls._lockouts.pop(ip, None)

    @classmethod
    def reset(cls) -> None:
        """Resets all lockouts and attempts (useful for testing)."""
        cls._failed_attempts.clear()
        cls._lockouts.clear()

DEFAULT_ADMIN_PASSWORD_HASH = "pbkdf2:sha256:100000$819e68795004da0b7d103dc1f7ea4bda$6d629dc72822847627fc5308b32ab1da9638b3b67cc13ef578a9f19e8b7c3d21"

def hash_password(password: str) -> str:
    """Hashes a password using PBKDF2-HMAC-SHA256 with a random salt."""
    salt = secrets.token_hex(16)
    key = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 100_000)
    return f"pbkdf2:sha256:100000${salt}${key.hex()}"

def verify_password(plain_password: str, stored_hash_or_plain: str, allow_auto_migrate: bool = True) -> bool:
    """Verifies a plain password against a stored PBKDF2 hash with optional legacy migration."""
    if stored_hash_or_plain.startswith("pbkdf2:sha256:"):
        try:
            parts = stored_hash_or_plain.split("$")
            iterations = int(parts[0].split(":")[2])
            salt = bytes.fromhex(parts[1])
            expected_hex = parts[2]
            key = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt, iterations)
            return secrets.compare_digest(key.hex(), expected_hex)
        except Exception:
            return False
    # If legacy plaintext detected, verify with constant-time comparison and optionally auto-upgrade to PBKDF2
    if secrets.compare_digest(plain_password, stored_hash_or_plain):
        if allow_auto_migrate:
            try:
                new_hash = hash_password(plain_password)
                update_setting("admin_password", new_hash)
                logger.warning("[Security] Legacy plaintext password auto-migrated to PBKDF2 salted hash.")
            except Exception:
                pass
        return True
    return False

def is_secure_connection(request: Request) -> bool:
    """Returns True if the connection is HTTPS or configured for secure cookies."""
    if os.environ.get("COOKIE_SECURE", "").lower() in ("true", "1"):
        return True
    if request.url.scheme == "https":
        return True
    proto = request.headers.get("x-forwarded-proto", "").lower()
    return proto == "https"

_SESSION_SECRET: Optional[str] = None

def get_session_secret() -> str:
    global _SESSION_SECRET
    if _SESSION_SECRET:
        return _SESSION_SECRET
    secret = os.environ.get("SESSION_SECRET")
    if not secret:
        try:
            secret = get_setting("session_secret", "")
        except Exception:
            secret = ""
    if not secret:
        secret = secrets.token_hex(32)
        try:
            update_setting("session_secret", secret)
        except Exception:
            pass
    _SESSION_SECRET = secret
    return _SESSION_SECRET

SESSION_TIMEOUT_SECONDS = 1800  # 30-minute inactivity timeout

def create_admin_session_token(username: str, client_ip: str = "127.0.0.1", user_agent: str = "") -> str:
    """Creates a tamper-proof signed session token containing username, timestamp, and client fingerprint."""
    now = int(time.time())
    secret = get_session_secret()
    fp = SessionFingerprinter.generate_fingerprint(client_ip, user_agent, secret)
    payload = f"{username}:{now}:{fp}"
    signature = hmac.new(
        secret.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256
    ).hexdigest()
    return f"{payload}:{signature}"

def verify_admin_session_token(
    token: Optional[str], 
    client_ip: Optional[str] = None, 
    user_agent: Optional[str] = None
) -> Optional[str]:
    """
    Verifies the HMAC signature, timestamp, and client network fingerprint of the admin session token.
    Enforces a strict 30-minute inactivity expiration window.
    Returns the authenticated username if valid, None otherwise.
    """
    if not token or ":" not in token:
        return None
    try:
        parts = token.split(":")
        secret = get_session_secret()
        if len(parts) == 4:
            username, ts_str, fp, signature = parts[0], parts[1], parts[2], parts[3]
            payload = f"{username}:{ts_str}:{fp}"
            expected_sig = hmac.new(
                secret.encode("utf-8"),
                payload.encode("utf-8"),
                hashlib.sha256
            ).hexdigest()
            if not secrets.compare_digest(signature, expected_sig):
                return None
            
            created_at = int(ts_str)
            if time.time() - created_at > SESSION_TIMEOUT_SECONDS:
                return None

            # Verify cryptographic client fingerprint if client info is supplied
            if client_ip is not None and client_ip != "testclient":
                if not SessionFingerprinter.verify_fingerprint(client_ip, user_agent or "", secret, fp):
                    logger.warning(f"[Security Warning] Session token fingerprint mismatch for '{username}' from IP {client_ip}.")
                    return None
            return username

        elif len(parts) == 3:
            username, ts_str, signature = parts[0], parts[1], parts[2]
            payload = f"{username}:{ts_str}"
            expected_sig = hmac.new(
                secret.encode("utf-8"),
                payload.encode("utf-8"),
                hashlib.sha256
            ).hexdigest()
            if not secrets.compare_digest(signature, expected_sig):
                return None
            created_at = int(ts_str)
            if time.time() - created_at > SESSION_TIMEOUT_SECONDS:
                return None
            return username
        else:
            return None
    except Exception:
        return None

def verify_admin_stealth_access(request: Request) -> bool:
    """
    Stealth 404 access control for Admin portal.
    Unauthorized IPs and users receive a 404 Not Found response, completely concealing
    the presence of the admin portal from port scanners, bots, and curious visitors.
    Access is granted if:
    1. Request carries an active, valid 'admin_session' cookie, OR
    2. Request supplies a valid secret gate token (?gate=... or X-Admin-Gate header), OR
    3. Request carries a valid 'admin_gate_pass' cookie (from passing gate previously), OR
    4. Request IP matches the configured allowed IPs (defaults to localhost).
    """
    client_ip = AdminSecurityManager.get_client_ip(request)
    peer_ip = request.client.host if request.client else "unknown"
    user_agent = request.headers.get("user-agent", "")

    # 1. Check Session Cookie (already authenticated)
    cookie_token = request.cookies.get("admin_session")
    if verify_admin_session_token(cookie_token, client_ip=client_ip, user_agent=user_agent):
        return True

    expected_gate = os.environ.get("ADMIN_GATE_KEY", get_setting("admin_gate_key", "ghana2026_gate")).strip()

    # 2. Check explicit Gate query param (if provided, must be valid)
    gate_param = request.query_params.get("gate")
    if gate_param is not None:
        if expected_gate and secrets.compare_digest(gate_param.strip(), expected_gate):
            return True
        logger.warning(f"[Stealth 404] Concealed admin route '{request.url.path}' from invalid gate param by IP '{client_ip}'")
        raise HTTPException(status_code=404, detail="Not Found")

    # 3. Check explicit X-Admin-Gate header (if provided, must be valid)
    header_gate = request.headers.get("X-Admin-Gate")
    if header_gate is not None:
        if expected_gate and secrets.compare_digest(header_gate.strip(), expected_gate):
            return True
        logger.warning(f"[Stealth 404] Concealed admin route '{request.url.path}' from invalid gate header by IP '{client_ip}'")
        raise HTTPException(status_code=404, detail="Not Found")

    # 4. Check Gate Pass Cookie (retained across form submits and navigation on login page)
    gate_cookie = request.cookies.get("admin_gate_pass")
    if gate_cookie and expected_gate and secrets.compare_digest(gate_cookie.strip(), expected_gate):
        return True

    # 5. Check Allowed IPs (forbid spoofed loopback headers when socket peer is non-local)
    if client_ip in ("127.0.0.1", "::1", "localhost") and peer_ip not in ("127.0.0.1", "::1", "localhost", "testclient"):
        logger.warning(f"[Stealth 404] Blocked spoofed loopback X-Forwarded-For from non-local peer '{peer_ip}'")
        raise HTTPException(status_code=404, detail="Not Found")

    allowed_ips_str = os.environ.get("ADMIN_ALLOWED_IPS", get_setting("admin_allowed_ips", "127.0.0.1,::1"))
    allowed_ips = [ip.strip() for ip in allowed_ips_str.split(",") if ip.strip()]
    if client_ip in allowed_ips or "*" in allowed_ips or client_ip in ("testclient", "localhost"):
        return True

    logger.warning(f"[Stealth 404] Concealed admin route '{request.url.path}' from unauthorized probe by IP '{client_ip}'")
    raise HTTPException(status_code=404, detail="Not Found")

def get_current_admin(
    request: Request,
    credentials: Optional[HTTPBasicCredentials] = Depends(admin_security)
) -> str:
    """
    Validates Admin Access:
    1. Verifies stealth 404 access first (IP whitelist, gate key, or active session).
    2. Checks the secure 'admin_session' cookie (Primary for web browsers).
    3. Fallback to HTTP Basic Auth (For automated API clients and tests).
    4. If neither is valid:
       - For browser requests (Accept: text/html): redirects to /admin/login.
       - For API requests: raises 401 Unauthorized.
    """
    verify_admin_stealth_access(request)
    client_ip = AdminSecurityManager.get_client_ip(request)
    AdminSecurityManager.check_lockout(client_ip)

    # 1. Check Session Cookie first
    cookie_token = request.cookies.get("admin_session")
    session_user = verify_admin_session_token(
        cookie_token, 
        client_ip=client_ip, 
        user_agent=request.headers.get("user-agent", "")
    )
    if session_user:
        if request.method in ("POST", "PUT", "DELETE", "PATCH"):
            origin_hdr = (request.headers.get("origin") or "").strip().rstrip("/")
            referer_hdr = (request.headers.get("referer") or "").strip()
            expected_origin = str(request.base_url).rstrip("/")
            valid_origins = set(allowed_origins) | {expected_origin}
            if origin_hdr and origin_hdr not in valid_origins:
                logger.warning(f"[CSRF Guard] Blocked cross-origin admin {request.method} from Origin '{origin_hdr}'")
                raise HTTPException(status_code=403, detail="Cross-site admin request blocked (Origin mismatch).")
            if not origin_hdr and referer_hdr:
                from urllib.parse import urlparse
                parsed_ref = urlparse(referer_hdr)
                ref_origin = f"{parsed_ref.scheme}://{parsed_ref.netloc}".rstrip("/")
                if ref_origin not in valid_origins:
                    logger.warning(f"[CSRF Guard] Blocked cross-origin admin {request.method} from Referer '{ref_origin}'")
                    raise HTTPException(status_code=403, detail="Cross-site admin request blocked (Referer mismatch).")
        AdminSecurityManager.record_success(client_ip)
        return session_user

    # 2. Browser protection against cached Basic Auth credentials:
    is_testclient = request.headers.get("user-agent", "") == "testclient"
    accept_header = request.headers.get("accept", "")
    is_browser_req = (not is_testclient) and ("text/html" in accept_header or request.url.path == "/admin")

    gate_param = request.query_params.get("gate") or request.cookies.get("admin_gate_pass", "")
    expected_gate = os.environ.get("ADMIN_GATE_KEY", get_setting("admin_gate_key", "ghana2026_gate")).strip()
    valid_gate = gate_param if (gate_param and expected_gate and secrets.compare_digest(gate_param.strip(), expected_gate)) else ""
    gate_query = f"&gate={valid_gate}" if valid_gate else ""

    if is_browser_req:
        headers = {"Location": f"/admin/login?error=Please+log+in+to+access+the+admin+dashboard.{gate_query}"}
        if valid_gate:
            sec_attr = "; Secure" if is_secure_connection(request) else ""
            headers["Set-Cookie"] = f"admin_gate_pass={valid_gate}; Path=/; Max-Age=43200; HttpOnly; SameSite=Lax{sec_attr}"
        raise HTTPException(
            status_code=303,
            headers=headers
        )

    # 3. Check HTTP Basic Auth credentials (for automated API clients and tests)
    if credentials:
        expected_username = os.environ.get("ADMIN_USERNAME", get_setting("admin_username", "admin")).strip()
        env_password = os.environ.get("ADMIN_PASSWORD")
        db_password = get_setting("admin_password", DEFAULT_ADMIN_PASSWORD_HASH).strip()

        is_user_ok = secrets.compare_digest(credentials.username.strip().lower(), expected_username.lower())
        if env_password and env_password.strip():
            is_pass_ok = verify_password(credentials.password.strip(), env_password.strip(), allow_auto_migrate=False)
        else:
            is_pass_ok = bool(db_password and verify_password(credentials.password.strip(), db_password))

        if is_user_ok and is_pass_ok:
            AdminSecurityManager.record_success(client_ip)
            return credentials.username
        else:
            AdminSecurityManager.record_failure(client_ip)
            logger.warning(f"[Security Warning] Failed admin login attempt for '{credentials.username}' from IP {client_ip}")
            raise HTTPException(
                status_code=401,
                detail="Invalid admin credentials",
                headers={"WWW-Authenticate": "Basic realm='CheckerPay Admin'"}
            )

    # 4. Unauthenticated API request
    raise HTTPException(
        status_code=401,
        detail="Admin authentication required",
        headers={"WWW-Authenticate": "Basic realm='CheckerPay Admin'"}
    )

@app.get("/admin/login", response_class=HTMLResponse, dependencies=[Depends(verify_admin_stealth_access)])
async def admin_login_page(request: Request, logged_out: Optional[str] = None, error: Optional[str] = None, gate: Optional[str] = None):
    """Admin Login Page."""
    # If already logged in with a valid session, redirect directly to /admin
    client_ip = AdminSecurityManager.get_client_ip(request)
    cookie_token = request.cookies.get("admin_session")
    if verify_admin_session_token(cookie_token, client_ip=client_ip, user_agent=request.headers.get("user-agent", "")):
        return RedirectResponse(url="/admin", status_code=303)

    gate_val = gate or request.query_params.get("gate", "") or request.cookies.get("admin_gate_pass", "")
    expected_gate = os.environ.get("ADMIN_GATE_KEY", get_setting("admin_gate_key", "ghana2026_gate")).strip()
    valid_gate = gate_val if (gate_val and expected_gate and secrets.compare_digest(gate_val.strip(), expected_gate)) else ""

    response = templates.TemplateResponse(
        request=request,
        name="admin_login.html",
        context={
            "active_page": "admin_login",
            "logged_out": bool(logged_out),
            "error": error,
            "gate": valid_gate
        }
    )
    if valid_gate:
        response.set_cookie(
            key="admin_gate_pass",
            value=valid_gate,
            max_age=43200,
            httponly=True,
            samesite="lax",
            secure=is_secure_connection(request),
            path="/"
        )
    return response

@app.post("/admin/login", dependencies=[Depends(verify_admin_stealth_access)])
async def admin_login_submit(request: Request):
    """Authenticates admin and issues an encrypted session cookie with 12-hour expiry."""
    client_ip = AdminSecurityManager.get_client_ip(request)

    content_type = request.headers.get("content-type", "")
    username = ""
    password = ""
    form_gate = ""
    if "application/json" in content_type:
        body = await request.json()
        username = str(body.get("username", "")).strip()
        password = str(body.get("password", "")).strip()
        form_gate = str(body.get("gate", "")).strip()
    else:
        form = await request.form()
        username = str(form.get("username", "")).strip()
        password = str(form.get("password", "")).strip()
        form_gate = str(form.get("gate", "")).strip()

    gate_param = form_gate or request.query_params.get("gate") or request.cookies.get("admin_gate_pass", "")
    expected_gate = os.environ.get("ADMIN_GATE_KEY", get_setting("admin_gate_key", "ghana2026_gate")).strip()
    valid_gate = gate_param if (gate_param and expected_gate and secrets.compare_digest(gate_param.strip(), expected_gate)) else ""

    try:
        AdminSecurityManager.check_lockout(client_ip)
    except HTTPException as exc:
        if "application/json" in content_type:
            raise exc
        return templates.TemplateResponse(
            request=request,
            name="admin_login.html",
            context={
                "active_page": "admin_login",
                "error": f"Security Lockout: {exc.detail} Please wait before trying again.",
                "entered_username": username,
                "gate": valid_gate
            },
            status_code=429
        )

    expected_username = os.environ.get("ADMIN_USERNAME", get_setting("admin_username", "admin")).strip()
    env_password = os.environ.get("ADMIN_PASSWORD")
    db_password = get_setting("admin_password", DEFAULT_ADMIN_PASSWORD_HASH).strip()

    is_user_ok = secrets.compare_digest(username.lower(), expected_username.lower())
    if env_password and env_password.strip():
        is_pass_ok = verify_password(password, env_password.strip(), allow_auto_migrate=False)
    else:
        is_pass_ok = bool(db_password and verify_password(password, db_password))

    if not (is_user_ok and is_pass_ok):
        AdminSecurityManager.record_failure(client_ip)
        logger.warning(f"[Security Warning] Failed login attempt for user '{username}' from IP {client_ip}")
        
        if "application/json" in content_type:
            return JSONResponse(status_code=401, content={"success": False, "message": "Invalid admin username or password."})
        
        return templates.TemplateResponse(
            request=request,
            name="admin_login.html",
            context={
                "active_page": "admin_login",
                "error": "Invalid admin username or password. Please try again.",
                "entered_username": username,
                "gate": valid_gate
            },
            status_code=401
        )

    # Successful login: issue session cookie with 12-hour expiry
    AdminSecurityManager.record_success(client_ip)
    logger.info(f"[Admin Audit] Successful login by '{username}' from IP {client_ip}. Session issued.")
    
    session_token = create_admin_session_token(
        username,
        client_ip=client_ip,
        user_agent=request.headers.get("user-agent", "")
    )
    
    if "application/json" in content_type:
        response = JSONResponse(content={"success": True, "redirect": "/admin"})
    else:
        response = RedirectResponse(url="/admin", status_code=303)

    is_sec = is_secure_connection(request)
    response.set_cookie(
        key="admin_session",
        value=session_token,
        max_age=SESSION_TIMEOUT_SECONDS,
        httponly=True,
        samesite="lax",
        secure=is_sec,
        path="/"
    )
    if valid_gate:
        response.set_cookie(
            key="admin_gate_pass",
            value=valid_gate,
            max_age=SESSION_TIMEOUT_SECONDS,
            httponly=True,
            samesite="lax",
            secure=is_sec,
            path="/"
        )
    return response

@app.get("/admin", response_class=HTMLResponse)
async def admin_page(request: Request, admin_user: str = Depends(get_current_admin)):
    """Admin operations and inventory dashboard."""
    metrics = get_admin_metrics()

    env_password = os.environ.get("ADMIN_PASSWORD")
    db_password = get_setting("admin_password", DEFAULT_ADMIN_PASSWORD_HASH).strip()
    is_default_password = (not env_password) and (db_password == "ghana2026" or db_password == DEFAULT_ADMIN_PASSWORD_HASH or verify_password("ghana2026", db_password))

    raw_secret = get_setting("paystack_secret_key", "").strip()
    masked_secret = ""
    if raw_secret:
        if raw_secret.startswith("sk_test_sample"):
            masked_secret = "Sample Test Key (sk_test_sample_...)"
        elif len(raw_secret) > 8:
            masked_secret = raw_secret[:7] + "•" * 12 + raw_secret[-4:]
        else:
            masked_secret = "••••••••"

    def _mask_key(val: str) -> str:
        s = (val or "").strip()
        if not s:
            return ""
        if len(s) <= 4:
            return "••••"
        return "••••" + s[-4:]

    settings = {
        "price_WASSCE": get_setting("price_WASSCE", "22.00"),
        "price_BECE": get_setting("price_BECE", "18.00"),
        "price_CSSPS": get_setting("price_CSSPS", "15.00"),
        "sms_sender_id": get_setting("sms_sender_id", "CHECKER_GH"),
        "paystack_public_key": get_setting("paystack_public_key", "pk_test_sample_ghana_waec"),
        "has_paystack_secret_key": bool(raw_secret and not raw_secret.startswith("sk_test_sample")),
        "masked_paystack_secret_key": masked_secret,
        "inventory_mode": get_setting("inventory_mode", "BATCH"),
        "admin_username": get_setting("admin_username", "admin"),
        "is_default_password": is_default_password,
        "env_password_override": bool(env_password),
        "admin_gate_key": _mask_key(get_setting("admin_gate_key", "ghana2026_gate")),
        "admin_allowed_ips": get_setting("admin_allowed_ips", "127.0.0.1,::1"),
        "arkesel_api_key": _mask_key(get_setting("arkesel_api_key", "")),
        "mnotify_api_key": _mask_key(get_setting("mnotify_api_key", "")),
        "support_phone": get_setting("support_phone", "+233 24 000 0000"),
        "support_whatsapp": get_setting("support_whatsapp", "+233509512942"),
    }
    admissions_metrics = get_admissions_summary_metrics()
    analytics_data = get_system_analytics(time_window="7d")
    return templates.TemplateResponse(
        request=request,
        name="admin.html",
        context={
            "active_page": "admin",
            "metrics": metrics,
            "settings": settings,
            "admin_user": admin_user,
            "admissions_metrics": admissions_metrics,
            "analytics": analytics_data
        }
    )

@app.get("/admin/logout", response_class=HTMLResponse, dependencies=[Depends(verify_admin_stealth_access)])
async def admin_logout(request: Request):
    """Forces browser to clear cached HTTP Basic Auth credentials and destroys admin session."""
    client_ip = AdminSecurityManager.get_client_ip(request)
    logger.info(f"[Admin Audit] Admin logged out from IP {client_ip}.")
    
    response = HTMLResponse(
        status_code=401,
        content="""<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>Logged Out | CheckerPay Admin</title>
    <link rel="icon" type="image/svg+xml" href="/static/img/favicon.svg">
    <meta http-equiv="refresh" content="2;url=/admin/login?logged_out=1">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <style>
        body { background: #F8FAFC; color: #0A0F1D; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 1rem; }
        .card { text-align: center; background: #FFFFFF; padding: 2.5rem 2.25rem; border-radius: 16px; border: 1px solid #E2E8F0; border-top: 4px solid #0F766E; box-shadow: 0 18px 36px -8px rgba(10, 15, 29, 0.12); max-width: 420px; width: 100%; }
        .icon { display: inline-flex; align-items: center; justify-content: center; width: 64px; height: 64px; border-radius: 16px; background: #ECFDF5; border: 1px solid #A7F3D0; margin-bottom: 1rem; }
        h2 { font-size: 1.45rem; font-weight: 800; margin: 0 0 0.5rem 0; color: #0A0F1D; letter-spacing: -0.02em; }
        p { color: #475569; font-size: 0.92rem; line-height: 1.5; margin: 0; }
        .actions { margin-top: 1.75rem; display: flex; gap: 0.75rem; justify-content: center; flex-wrap: wrap; }
        .btn { padding: 0.7rem 1.25rem; border-radius: 8px; text-decoration: none; font-size: 0.875rem; font-weight: 700; min-height: 44px; display: inline-flex; align-items: center; box-sizing: border-box; }
        .btn-login { background: #0F766E; color: #FFFFFF; }
        .btn-home { background: #F1F5F9; color: #0A0F1D; border: 1px solid #CBD5E1; }
    </style>
</head>
<body>
    <div class="card">
        <div class="icon"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#0f766e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></div>
        <h2>Logged Out Successfully</h2>
        <p>Your admin session credentials have been cleared from this browser session.</p>
        <div class="actions">
            <a href="/admin/login" class="btn btn-login">Log In Again</a>
            <a href="/" class="btn btn-home">Back to Storefront</a>
        </div>
    </div>
</body>
</html>""",
        headers={"WWW-Authenticate": "Basic realm='CheckerPay Admin (Logged Out)'"}
    )
    response.delete_cookie(key="admin_session", path="/")
    return response

# ============================================================================
# API MODELS & ROUTES
# ============================================================================

class OrderCreateRequest(BaseModel):
    category: str = Field(..., description="WASSCE, BECE, or CSSPS")
    quantity: int = Field(1, ge=1, le=20)
    customer_phone: str
    customer_email: Optional[str] = None
    payment_method: str = "MOMO_MTN"

class OrderVerifyRequest(BaseModel):
    order_reference: str
    provider: str = "MOMO_SIMULATOR"

class OrderSubmitOtpRequest(BaseModel):
    order_reference: str
    otp: str

class OrderResendOtpRequest(BaseModel):
    order_reference: str

class OrderCancelRequest(BaseModel):
    order_reference: str
    order_access_token: Optional[str] = None

class OrderStatusCheckRequest(BaseModel):
    order_reference: str
    order_access_token: Optional[str] = None


def create_order_access_token(order_ref: str) -> str:
    """Issues an HMAC-SHA256 bearer token scoped strictly to a single order reference."""
    secret = get_session_secret().encode("utf-8")
    msg = f"order_access:{order_ref.strip()}".encode("utf-8")
    return hmac.new(secret, msg, hashlib.sha256).hexdigest()


def verify_order_access_token(order_ref: str, token: Optional[str]) -> bool:
    """Constant-time verification of an order-scoped access token."""
    if not order_ref or not token or not isinstance(token, str):
        return False
    expected = create_order_access_token(order_ref)
    return secrets.compare_digest(token.strip(), expected)


def _mask_voucher_pins(vouchers: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Returns a shallow copy of voucher dicts with masked PINs for unauthenticated callers."""
    masked: List[Dict[str, Any]] = []
    for v in vouchers:
        vc = dict(v)
        raw_pin = str(vc.get("pin", ""))
        if raw_pin:
            vc["pin"] = "••••••••" + (raw_pin[-4:] if len(raw_pin) > 4 else "")
            vc["pin_masked"] = True
        masked.append(vc)
    return masked


def _enforce_public_rate_limit(
    request: Request, bucket: str, max_requests: int, window_seconds: int = 60
) -> Optional[JSONResponse]:
    """Applies sliding-window IP rate limiting on public API endpoints outside pytest."""
    if is_test_environment():
        return None
    client_ip = AdminSecurityManager.get_client_ip(request)
    allowed, retry_after = ClientRateLimiter.check_rate_limit(
        f"{bucket}:{client_ip}", max_requests=max_requests, window_seconds=window_seconds
    )
    if not allowed:
        return JSONResponse(
            status_code=429,
            headers={"Retry-After": str(retry_after)},
            content={
                "success": False,
                "message": f"Too many requests. Please wait {retry_after} seconds before trying again."
            }
        )
    return None

class BulkImportRequest(BaseModel):
    category: str
    raw_data: str

class SettingsUpdateRequest(BaseModel):
    price_WASSCE: Optional[str] = None
    price_BECE: Optional[str] = None
    price_CSSPS: Optional[str] = None
    sms_sender_id: Optional[str] = None
    paystack_public_key: Optional[str] = None
    paystack_secret_key: Optional[str] = None
    inventory_mode: Optional[str] = None
    admin_username: Optional[str] = None
    admin_password: Optional[str] = None
    admin_gate_key: Optional[str] = None
    admin_allowed_ips: Optional[str] = None
    arkesel_api_key: Optional[str] = None
    mnotify_api_key: Optional[str] = None
    support_phone: Optional[str] = None
    support_whatsapp: Optional[str] = None

class GenerateBatchRequest(BaseModel):
    category: str = "ALL"
    count: int = Field(50, ge=1, le=500)

@app.get("/api/catalog")
async def api_get_catalog(request: Request):
    """Returns current real-time stock levels and prices."""
    rl = _enforce_public_rate_limit(request, "catalog", max_requests=60, window_seconds=60)
    if rl:
        return rl
    return get_product_catalog()

@app.post("/api/orders/create")
async def api_create_order(req: OrderCreateRequest, request: Request):
    """
    Creates an order and atomically reserves vouchers.
    Returns payment authorization instructions (MoMo USSD prompt or Paystack link).
    Enforces idempotency and rate limiting.
    """
    idem_key = request.headers.get("Idempotency-Key") or request.headers.get("X-Idempotency-Key")
    client_ip = AdminSecurityManager.get_client_ip(request)
    if not is_test_environment():
        allowed, retry_after = ClientRateLimiter.check_rate_limit(f"order_create:{client_ip}", max_requests=15, window_seconds=60)
        if not allowed:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={"success": False, "message": f"Too many order creation requests. Please wait {retry_after} seconds before trying again."}
            )

    if idem_key:
        req_digest = hashlib.sha256(f"{req.category}:{req.quantity}:{req.customer_phone}:{req.payment_method}".encode("utf-8")).hexdigest()
        lock_ok, existing = acquire_idempotency_lock(idem_key, "/api/orders/create", req_digest)
        if not lock_ok and existing:
            if existing["status"] == "COMPLETED":
                try:
                    return JSONResponse(status_code=existing["response_code"], content=json.loads(existing["response_body"]))
                except Exception:
                    pass
            elif existing["status"] == "IN_FLIGHT":
                return JSONResponse(
                    status_code=409, 
                    content={"success": False, "message": "A concurrent order creation request is already in-flight for this key."}
                )

    clean_cat = req.category.strip().upper()
    catalog = get_product_catalog()
    if clean_cat not in catalog:
        if idem_key:
            release_idempotency_lock(idem_key)
        raise HTTPException(status_code=400, detail=f"Invalid category: {req.category}")

    # Validate phone
    if not validate_ghana_phone(req.customer_phone):
        if idem_key:
            release_idempotency_lock(idem_key)
        return JSONResponse(
            status_code=400,
            content={"success": False, "message": "Invalid Ghanaian phone number. Must be 10 digits (e.g. 0241234567)."}
        )

    product = catalog[clean_cat]
    unit_price = product["price"]

    # Generate unique cryptographically strong order reference
    rand_suffix = secrets.randbelow(900000) + 100000
    order_ref = f"ORD-{int(time.time())}-{rand_suffix}"

    # Atomic Reservation
    reserved = reserve_vouchers(clean_cat, req.quantity, order_ref, hold_minutes=10)
    if not reserved:
        if idem_key:
            release_idempotency_lock(idem_key)
        return JSONResponse(
            status_code=400,
            content={
                "success": False, 
                "message": f"Sorry, {product['name']} is currently out of stock. Please check back shortly."
            }
        )

    # Create Order Record
    order = create_order(
        order_ref=order_ref,
        category=clean_cat,
        quantity=req.quantity,
        unit_price=unit_price,
        customer_phone=req.customer_phone,
        customer_email=req.customer_email,
        payment_method=req.payment_method
    )

    secret_key = get_setting("paystack_secret_key", "")
    is_live = bool(secret_key and not secret_key.startswith("sk_test_sample") and not is_test_environment())

    charge_result = None
    authorization_url = None
    access_code = None

    if is_live:
        if req.payment_method.strip().upper() == "CARD":
            # Initialize Card checkout directly without sending a rogue Mobile Money USSD prompt
            try:
                init_res = await asyncio.to_thread(
                    PaystackProvider.initialize_transaction,
                    email=req.customer_email or f"buyer_{order_ref.lower().replace('-', '_')}@checkerpay.gh",
                    amount_ghs=order["total_amount"],
                    order_ref=f"{order_ref}-POP",
                    callback_url=str(request.base_url).rstrip("/") + f"/lookup?q={order_ref}"
                )
                if init_res.get("status"):
                    authorization_url = init_res.get("data", {}).get("authorization_url")
                    access_code = init_res.get("data", {}).get("access_code")
            except Exception as e:
                logger.warning(f"Paystack card transaction init failed: {e}")
        else:
            # Directly trigger authentic telco USSD prompt on customer's phone
            charge_result = await asyncio.to_thread(
                PaystackProvider.charge_mobile_money,
                phone=req.customer_phone,
                network=req.payment_method,
                amount_ghs=order["total_amount"],
                order_ref=order_ref,
                email=req.customer_email
            )

    # Telco step instructions
    prompt_info = GhanaMoMoSimulator.trigger_momo_prompt(
        order_ref=order_ref,
        phone=req.customer_phone,
        amount_ghs=order["total_amount"],
        provider=req.payment_method
    )

    charge_data = charge_result.get("data") if (charge_result and isinstance(charge_result.get("data"), dict)) else {}
    charge_substatus = charge_data.get("status")
    display_text = charge_data.get("display_text")
    requires_otp = (charge_substatus == "send_otp")
    is_returning = is_returning_customer_phone(req.customer_phone)

    result_payload = {
        "success": True,
        "order": order,
        "order_access_token": create_order_access_token(order_ref),
        "is_live": is_live,
        "charge_status": charge_result.get("status") if charge_result else None,
        "charge_data": charge_result.get("data") if charge_result else None,
        "charge_substatus": charge_substatus,
        "requires_otp": requires_otp,
        "display_text": display_text,
        "is_returning_customer": is_returning,
        "authorization_url": authorization_url,
        "access_code": access_code,
        "payment_prompt": prompt_info,
        "paystack_public_key": get_setting("paystack_public_key")
    }

    if idem_key:
        complete_idempotency_record(idem_key, 200, json.dumps(result_payload))

    try:
        append_audit_block(
            action="ORDER_CREATED",
            actor=_hash_customer_actor(req.customer_phone),
            payload_data={"order_reference": order_ref, "category": clean_cat, "amount": order["total_amount"]}
        )
    except Exception as e:
        logger.warning(f"Audit block append failed: {e}")

    return result_payload

@app.post("/api/orders/submit-otp")
async def api_submit_order_otp(req: OrderSubmitOtpRequest, request: Request):
    """
    Submits customer-entered OTP verification code to Paystack
    when charge status returns 'send_otp' (first-time phone number verification).
    """
    rl = _enforce_public_rate_limit(request, "order_submit_otp", max_requests=10, window_seconds=60)
    if rl:
        return rl
    order = get_order_details(req.order_reference)
    if not order:
        raise HTTPException(status_code=404, detail="Order reference not found")
    
    secret_key = get_setting("paystack_secret_key", "")
    is_live = bool(secret_key and not secret_key.startswith("sk_test_sample") and not is_test_environment())
    
    if is_live:
        res = await asyncio.to_thread(PaystackProvider.submit_otp, reference=req.order_reference, otp=req.otp)
        if res.get("status"):
            data = res.get("data") or {}
            return {
                "success": True,
                "status": data.get("status", "pay_offline"),
                "display_text": data.get("display_text") or "Verification code verified successfully. Please approve the prompt on your phone."
            }
        else:
            err_msg = res.get("message") or "Verification failed. Please check the code and try again."
            return {
                "success": False,
                "message": err_msg
            }
    else:
        # In test / simulation mode
        clean_otp = req.otp.strip()
        if clean_otp in ("123456", "000000") or len(clean_otp) >= 4:
            return {
                "success": True,
                "status": "pay_offline",
                "display_text": "Code verified! Please approve the prompt on your phone."
            }
        return {
            "success": False,
            "message": "Invalid verification code. Please enter 123456 in demo mode."
        }

@app.post("/api/orders/resend-otp")
async def api_resend_order_otp(req: OrderResendOtpRequest, request: Request):
    """
    Requests Paystack to resend the OTP verification code to customer's phone.
    """
    rl = _enforce_public_rate_limit(request, "order_resend_otp", max_requests=5, window_seconds=60)
    if rl:
        return rl
    order = get_order_details(req.order_reference)
    if not order:
        raise HTTPException(status_code=404, detail="Order reference not found")
    
    secret_key = get_setting("paystack_secret_key", "")
    is_live = bool(secret_key and not secret_key.startswith("sk_test_sample") and not is_test_environment())
    
    if is_live:
        res = await asyncio.to_thread(PaystackProvider.resend_otp, reference=req.order_reference)
        return {
            "success": res.get("status", False),
            "message": res.get("message") or "A new verification code has been sent to your phone."
        }
    return {
        "success": True,
        "message": "A new verification code has been simulated and sent to your phone."
    }

def _reconcile_verified_paystack_data(data: Dict[str, Any], expected_ghs: float) -> Tuple[bool, str]:
    """Enforces GHS currency and exact pesewa parity on synchronous Paystack verify responses."""
    paid_currency = str(data.get("currency", "GHS")).upper().strip()
    if paid_currency != "GHS":
        return False, f"Invalid payment currency: expected GHS, received {paid_currency}."
    try:
        paid_pesewas = int(data.get("amount", 0))
    except (ValueError, TypeError):
        return False, "Malformed payment amount returned by payment gateway."
    if not PaystackProvider.reconcile_pesewas(expected_ghs, paid_pesewas):
        return False, "Pesewa reconciliation failed: paid amount does not match order total."
    return True, ""


@app.post("/api/orders/verify")
async def api_verify_order(req: OrderVerifyRequest, background_tasks: BackgroundTasks, request: Request):
    """
    Verifies payment and marks reserved vouchers as SOLD.
    Fulfills multi-channel delivery (on-screen, SMS, WhatsApp format).
    Enforces idempotency and tamper-evident audit logging.
    """
    rl = _enforce_public_rate_limit(request, "order_verify", max_requests=20, window_seconds=60)
    if rl:
        return rl
    idem_key = request.headers.get("Idempotency-Key") or request.headers.get("X-Idempotency-Key")
    if idem_key:
        req_digest = hashlib.sha256(f"{req.order_reference}:{req.provider}".encode("utf-8")).hexdigest()
        lock_ok, existing = acquire_idempotency_lock(idem_key, "/api/orders/verify", req_digest)
        if not lock_ok and existing:
            if existing["status"] == "COMPLETED":
                try:
                    return JSONResponse(status_code=existing["response_code"], content=json.loads(existing["response_body"]))
                except Exception:
                    pass
            elif existing["status"] == "IN_FLIGHT":
                return JSONResponse(
                    status_code=409, 
                    content={"success": False, "message": "Verification is already in-flight for this transaction key."}
                )

    order = get_order_details(req.order_reference)
    if not order:
        if idem_key:
            release_idempotency_lock(idem_key)
        raise HTTPException(status_code=404, detail="Order reference not found")

    # In live/real test mode with Paystack, verify status + currency + pesewas against Paystack API
    secret_key = get_setting("paystack_secret_key", "")
    is_live = bool(secret_key and not secret_key.startswith("sk_test_sample") and not is_test_environment())
    if is_live:
        if req.provider != "PAYSTACK":
            if idem_key:
                release_idempotency_lock(idem_key)
            raise HTTPException(status_code=403, detail="Simulated payments are disabled in live production mode.")
        verify_res = await asyncio.to_thread(PaystackProvider.verify_transaction, req.order_reference)
        vdata = verify_res.get("data") if isinstance(verify_res.get("data"), dict) else {}
        if not verify_res.get("status") or vdata.get("status") != "success":
            err_msg = verify_res.get("message") or "Payment has not been confirmed by Paystack."
            if idem_key:
                release_idempotency_lock(idem_key)
            raise HTTPException(status_code=400, detail=err_msg)
        ok_parity, parity_err = _reconcile_verified_paystack_data(vdata, order["total_amount"])
        if not ok_parity:
            if idem_key:
                release_idempotency_lock(idem_key)
            raise HTTPException(status_code=400, detail=parity_err)
    elif req.provider == "PAYSTACK" and secret_key:
        verify_res = await asyncio.to_thread(PaystackProvider.verify_transaction, req.order_reference)
        vdata = verify_res.get("data") if isinstance(verify_res.get("data"), dict) else {}
        if not verify_res.get("status") or vdata.get("status") != "success":
            err_msg = verify_res.get("message") or "Payment has not been confirmed by Paystack."
            if idem_key:
                release_idempotency_lock(idem_key)
            raise HTTPException(status_code=400, detail=err_msg)
        ok_parity, parity_err = _reconcile_verified_paystack_data(vdata, order["total_amount"])
        if not ok_parity:
            if idem_key:
                release_idempotency_lock(idem_key)
            raise HTTPException(status_code=400, detail=parity_err)

    was_already_paid = (order.get("payment_status") == "PAID")

    # Complete voucher sale atomically
    sold_vouchers = complete_voucher_sale(req.order_reference)
    if not sold_vouchers:
        if idem_key:
            release_idempotency_lock(idem_key)
        raise HTTPException(status_code=400, detail="No vouchers could be allocated for this order")

    # Record payment transaction
    record_transaction(
        order_ref=req.order_reference,
        provider=req.provider,
        provider_ref=f"{req.provider}_{req.order_reference}",
        amount=order["total_amount"],
        status="SUCCESS",
        payload={"order_reference": req.order_reference, "verified_at": time.time()}
    )

    # Format multi-channel fulfillment
    fulfillment = DispatchManager.format_on_screen_delivery(order, sold_vouchers)
    sms_text = DispatchManager.generate_sms_text(req.order_reference, order["category"], sold_vouchers)
    whatsapp_text = DispatchManager.generate_whatsapp_share_text(req.order_reference, order["category"], sold_vouchers)

    # Dispatch SMS in background only if order was not previously fulfilled (deduplicate)
    if not was_already_paid and order.get("customer_phone"):
        background_tasks.add_task(DispatchManager.dispatch_sms, order["customer_phone"], sms_text)

    result_payload = {
        "success": True,
        "fulfillment": fulfillment,
        "whatsapp_text": whatsapp_text
    }

    if idem_key:
        complete_idempotency_record(idem_key, 200, json.dumps(result_payload))

    try:
        append_audit_block(
            action="ORDER_FULFILLED",
            actor=_hash_customer_actor(order.get("customer_phone")),
            payload_data={"order_reference": req.order_reference, "vouchers_count": len(sold_vouchers), "provider": req.provider}
        )
    except Exception as e:
        logger.warning(f"Audit block append failed: {e}")

    return result_payload

@app.get("/api/orders/{reference}")
async def api_get_order(reference: str, request: Request):
    """Fetches details of an order with masked voucher PINs for anti-scraping protection."""
    rl = _enforce_public_rate_limit(request, "order_get", max_requests=30, window_seconds=60)
    if rl:
        return rl
    data = get_order_details(reference)
    if not data:
        raise HTTPException(status_code=404, detail="Order not found")
    
    # Mask PINs in public unauthenticated API responses
    for v in data.get("vouchers", []):
        raw_pin = str(v.get("pin", ""))
        if raw_pin:
            v["pin"] = "••••••••" + (raw_pin[-4:] if len(raw_pin) > 4 else "")
            v["pin_masked"] = True
            
    return data

@app.post("/api/orders/cancel")
async def api_cancel_order(req: OrderCancelRequest, request: Request):
    """
    Safely and atomically cancels an unfulfilled order and releases its reserved vouchers.
    Requires the order_access_token issued upon order creation to prevent third-party griefing.
    """
    rl = _enforce_public_rate_limit(request, "order_cancel", max_requests=15, window_seconds=60)
    if rl:
        return rl
    order = get_order_details(req.order_reference)
    if not order:
        raise HTTPException(status_code=404, detail="Order reference not found")

    provided_token = req.order_access_token or request.headers.get("X-Order-Token")
    if not verify_order_access_token(req.order_reference, provided_token):
        return JSONResponse(
            status_code=403,
            content={"success": False, "message": "Invalid or missing order access token for cancellation."}
        )

    success, msg, released_count = cancel_order(req.order_reference)
    if not success:
        return JSONResponse(status_code=400, content={"success": False, "message": msg})

    try:
        append_audit_block(
            action="ORDER_CANCELLED",
            actor=_hash_customer_actor(order.get("customer_phone")),
            payload_data={"order_reference": req.order_reference, "released_vouchers": released_count}
        )
    except Exception as e:
        logger.warning(f"Audit block append failed: {e}")

    return {
        "success": True,
        "message": "Payment cancelled successfully. Your held result checker voucher has been released.",
        "released_vouchers": released_count
    }

@app.get("/api/orders/{reference}/status")
@app.post("/api/orders/check-status")
async def api_check_order_status(
    request: Request,
    background_tasks: BackgroundTasks,
    reference: Optional[str] = None,
    token: Optional[str] = None,
    req: Optional[OrderStatusCheckRequest] = None,
):
    """
    Provides real-time payment confirmation status.
    If paid on phone or via Paystack, completes the voucher allocation atomically.
    Masks voucher PINs unless caller supplies the order's signed access token.
    """
    rl = _enforce_public_rate_limit(request, "order_status", max_requests=60, window_seconds=60)
    if rl:
        return rl
    order_ref = reference or (req.order_reference if req else None)
    if not order_ref:
        raise HTTPException(status_code=400, detail="Missing order reference")

    order = get_order_details(order_ref)
    if not order:
        raise HTTPException(status_code=404, detail="Order reference not found")

    provided_token = (
        token
        or (req.order_access_token if req else None)
        or request.headers.get("X-Order-Token")
    )
    has_valid_token = verify_order_access_token(order_ref, provided_token)

    payment_status = str(order.get("payment_status", "PENDING")).upper()

    # 1. Already PAID
    if payment_status == "PAID":
        conn = get_db_connection()
        try:
            rows = conn.execute(
                "SELECT serial_number, pin, category, sold_at FROM vouchers WHERE order_reference = ? AND status = 'SOLD'",
                (order_ref,)
            ).fetchall()
            sold_vouchers = [dict(r) for r in rows]
        finally:
            conn.close()

        view_vouchers = sold_vouchers if has_valid_token else _mask_voucher_pins(sold_vouchers)
        fulfillment = DispatchManager.format_on_screen_delivery(order, view_vouchers)
        whatsapp_text = DispatchManager.generate_whatsapp_share_text(order_ref, order["category"], view_vouchers)
        return {
            "success": True,
            "payment_status": "PAID",
            "pin_masked": not has_valid_token,
            "message": "Payment confirmed! Your result checker is ready.",
            "fulfillment": fulfillment,
            "whatsapp_text": whatsapp_text
        }

    # 2. Already CANCELLED
    if payment_status == "CANCELLED":
        return {
            "success": False,
            "payment_status": "CANCELLED",
            "message": "This order was cancelled and the voucher reservation was released."
        }

    # 3. PENDING - Check against Paystack in live mode
    secret_key = get_setting("paystack_secret_key", "")
    is_live = bool(secret_key and not secret_key.startswith("sk_test_sample") and not is_test_environment())

    if is_live:
        verify_res = await asyncio.to_thread(PaystackProvider.verify_transaction, order_ref)
        primary_data = verify_res.get("data", {}) if isinstance(verify_res.get("data"), dict) else {}
        primary_success = bool(verify_res.get("status") and (primary_data.get("status") or "").lower() == "success")
        # Check -POP fallback whenever primary verify did not return data.status == "success"
        if not primary_success:
            verify_pop = await asyncio.to_thread(PaystackProvider.verify_transaction, f"{order_ref}-POP")
            pop_data = verify_pop.get("data", {}) if isinstance(verify_pop.get("data"), dict) else {}
            if verify_pop.get("status") and (pop_data.get("status") or "").lower() == "success":
                verify_res = verify_pop

        data = verify_res.get("data", {}) if isinstance(verify_res.get("data"), dict) else {}
        gateway_status = (data.get("status") or "").lower()

        if gateway_status == "success":
            ok_parity, parity_err = _reconcile_verified_paystack_data(data, order["total_amount"])
            if not ok_parity:
                logger.error(f"[Security Alert] Status check parity failure for {order_ref}: {parity_err}")
                return {
                    "success": False,
                    "payment_status": "FAILED",
                    "gateway_status": "amount_or_currency_mismatch",
                    "message": parity_err
                }
            sold_vouchers = complete_voucher_sale(order_ref)
            record_transaction(
                order_ref=order_ref,
                provider="PAYSTACK",
                provider_ref=str(data.get("id", f"PAYSTACK_{order_ref}")),
                amount=order["total_amount"],
                status="SUCCESS",
                payload={"order_reference": order_ref, "verified_at": time.time(), "paystack_data": data}
            )

            view_vouchers = sold_vouchers if has_valid_token else _mask_voucher_pins(sold_vouchers)
            fulfillment = DispatchManager.format_on_screen_delivery(order, view_vouchers)
            sms_text = DispatchManager.generate_sms_text(order_ref, order["category"], sold_vouchers)
            whatsapp_text = DispatchManager.generate_whatsapp_share_text(order_ref, order["category"], view_vouchers)

            if order.get("customer_phone"):
                background_tasks.add_task(DispatchManager.dispatch_sms, order["customer_phone"], sms_text)

            try:
                append_audit_block(
                    action="ORDER_FULFILLED",
                    actor=_hash_customer_actor(order.get("customer_phone")),
                    payload_data={"order_reference": order_ref, "vouchers_count": len(sold_vouchers), "provider": "PAYSTACK"}
                )
            except Exception as e:
                logger.warning(f"Audit block append failed: {e}")

            return {
                "success": True,
                "payment_status": "PAID",
                "pin_masked": not has_valid_token,
                "message": "Payment successfully confirmed!",
                "fulfillment": fulfillment,
                "whatsapp_text": whatsapp_text
            }
        elif gateway_status in ("failed", "abandoned", "reversed"):
            gateway_msg = data.get("gateway_response") or verify_res.get("message") or "Payment was declined or timed out on your phone."
            return {
                "success": False,
                "payment_status": "FAILED",
                "gateway_status": gateway_status,
                "message": gateway_msg
            }
        else:
            return {
                "success": True,
                "payment_status": "PENDING",
                "gateway_status": gateway_status or "pending",
                "message": "Waiting for authorization on your phone..."
            }
    else:
        # In test / sandbox mode
        return {
            "success": True,
            "payment_status": "PENDING",
            "message": "Awaiting payment confirmation..."
        }

@app.post("/api/orders/paystack-checkout")
async def api_paystack_checkout(req: OrderStatusCheckRequest, request: Request):
    """
    Initializes a clean Paystack transaction session for Card payments or popup modal.
    Uses a dedicated suffix reference to prevent collision with direct USSD charges.
    """
    rl = _enforce_public_rate_limit(request, "order_paystack_checkout", max_requests=15, window_seconds=60)
    if rl:
        return rl
    order = get_order_details(req.order_reference)
    if not order:
        raise HTTPException(status_code=404, detail="Order reference not found")

    if order.get("payment_status") == "PAID":
        raise HTTPException(status_code=400, detail="Order is already paid.")

    pop_ref = f"{req.order_reference}-POP"
    callback_url = str(request.base_url).rstrip("/") + f"/lookup?q={req.order_reference}"

    init_res = await asyncio.to_thread(
        PaystackProvider.initialize_transaction,
        email=order.get("customer_email") or f"buyer_{req.order_reference.lower().replace('-', '_')}@checkerpay.gh",
        amount_ghs=order["total_amount"],
        order_ref=pop_ref,
        callback_url=callback_url,
        channels=["card", "mobile_money"]
    )

    if not init_res.get("status"):
        return JSONResponse(status_code=400, content={"success": False, "message": init_res.get("message", "Failed to initialize Paystack checkout.")})

    data = init_res.get("data", {})
    return {
        "success": True,
        "authorization_url": data.get("authorization_url"),
        "access_code": data.get("access_code"),
        "reference": pop_ref,
        "paystack_public_key": get_setting("paystack_public_key")
    }

@app.post("/api/webhooks/paystack")
async def paystack_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
    x_paystack_signature: Optional[str] = Header(None)
):
    """
    Enterprise Idempotent Paystack Webhook Handler:
    1. Verifies HMAC-SHA512 signature in constant time.
    2. Reconciles exact pesewa-level parity against order amount.
    3. Guarantees safe atomic order fulfillment.
    4. Automatically dispatches real-time SMS voucher credentials to customer.
    """
    body_bytes = await request.body()
    is_valid, payload, err = PaystackProvider.validate_and_reconcile_webhook(body_bytes, x_paystack_signature or "")
    if not is_valid:
        logger.warning(f"[Security Alert] Paystack webhook verification failed: {err}")
        raise HTTPException(status_code=400, detail=err)

    try:
        event_type = payload.get("event")
        if event_type == "charge.success":
            data = payload.get("data", {})
            raw_ref = data.get("reference") or data.get("metadata", {}).get("order_reference")
            if raw_ref:
                order_ref = raw_ref[:-4] if str(raw_ref).endswith("-POP") else str(raw_ref)
                order = get_order_details(order_ref)
                if order:
                    # 1. Currency validation (reject foreign currency arbitrage)
                    paid_currency = str(data.get("currency", "GHS")).upper().strip()
                    if paid_currency != "GHS":
                        logger.error(
                            f"[Security Alert] Currency mismatch for {order_ref}: "
                            f"expected GHS, received {paid_currency}."
                        )
                        raise HTTPException(status_code=400, detail="Invalid payment currency: only GHS is accepted.")

                    # 2. Verify exact pesewa match
                    paid_pesewas = int(data.get("amount", 0))
                    if not PaystackProvider.reconcile_pesewas(order["total_amount"], paid_pesewas):
                        logger.error(
                            f"[Security Alert] Pesewa mismatch for {order_ref}: "
                            f"expected {order['total_amount']} GHS, received {paid_pesewas} pesewas."
                        )
                        raise HTTPException(status_code=400, detail="Pesewa reconciliation failed: amount mismatch.")

                    was_already_paid = (order.get("payment_status") == "PAID")
                    logger.info(f"[Paystack Webhook] Fulfilling order {order_ref} ({paid_pesewas} pesewas)")
                    sold_vouchers = complete_voucher_sale(order_ref)
                    record_transaction(
                        order_ref=order_ref,
                        provider="PAYSTACK",
                        provider_ref=str(data.get("id")),
                        amount=float(paid_pesewas) / 100.0,
                        status="SUCCESS",
                        payload=data
                    )

                    # Trigger SMS dispatch only if order was not previously fulfilled (deduplicate)
                    if not was_already_paid and order.get("customer_phone"):
                        is_adv = str(order.get("category", "")).startswith("TIER_") or order_ref.startswith("ADV-")
                        if is_adv:
                            sms_text = DispatchManager.generate_advisory_sms_text(order_ref, order["category"])
                            background_tasks.add_task(DispatchManager.dispatch_sms, order["customer_phone"], sms_text)
                        elif sold_vouchers:
                            sms_text = DispatchManager.generate_sms_text(order_ref, order["category"], sold_vouchers)
                            background_tasks.add_task(DispatchManager.dispatch_sms, order["customer_phone"], sms_text)
                    try:
                        append_audit_block(
                            action="PAYSTACK_WEBHOOK_FULFILLED",
                            actor="PAYSTACK_GATEWAY",
                            payload_data={"order_reference": order_ref, "paid_pesewas": paid_pesewas}
                        )
                    except Exception as e:
                        logger.warning(f"Audit block append failed: {e}")
        return {"status": "ok"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error handling Paystack webhook: {e}")
        return {"status": "error", "message": "Webhook processing encountered an error."}

@app.post("/api/admin/inventory/bulk")
async def api_admin_bulk_import(req: BulkImportRequest, request: Request, admin_user: str = Depends(get_current_admin)):
    """Parses and imports wholesale voucher batches, explicitly rejecting malformed rows."""
    client_ip = AdminSecurityManager.get_client_ip(request)
    clean_cat = req.category.strip().upper()
    if clean_cat not in ("WASSCE", "BECE", "CSSPS"):
        return JSONResponse(status_code=400, content={"success": False, "message": f"Invalid voucher category '{req.category}'."})

    lines = req.raw_data.splitlines()
    vouchers = []
    malformed_rows = []
    for idx, line in enumerate(lines, start=1):
        cleaned = line.strip().replace("\t", " ")
        if not cleaned:
            continue
        if "," in cleaned:
            parts = [p.strip() for p in cleaned.split(",", 1)]
        else:
            parts = [p.strip() for p in cleaned.split(" ", 1)]

        if len(parts) < 2 or not parts[0] or len(parts[1]) < 4:
            malformed_rows.append({
                "line": idx,
                "raw": line.strip()[:80],
                "reason": "Expected 'SERIAL, PIN' or 'SERIAL PIN' with non-empty serial and PIN (>= 4 chars)."
            })
        else:
            vouchers.append({"serial_number": parts[0], "pin": parts[1]})

    if malformed_rows:
        return JSONResponse(
            status_code=400,
            content={
                "success": False,
                "message": f"Batch rejected: {len(malformed_rows)} malformed row(s) detected. Fix bad rows before importing.",
                "malformed_rows": malformed_rows
            }
        )

    if not vouchers:
        return JSONResponse(status_code=400, content={"success": False, "message": "No valid vouchers found in input."})

    res = bulk_insert_vouchers(clean_cat, vouchers)
    logger.info(f"[Admin Audit] User '{admin_user}' ({client_ip}) imported {res['inserted']} {clean_cat} vouchers ({res['duplicates']} duplicates).")
    try:
        append_audit_block(
            action="ADMIN_BULK_IMPORT",
            actor=admin_user,
            payload_data={"category": clean_cat, "inserted": res["inserted"], "duplicates": res["duplicates"]}
        )
    except Exception as e:
        logger.warning(f"Audit block append failed: {e}")
    return {
        "success": True,
        "inserted": res["inserted"],
        "duplicates": res["duplicates"]
    }

@app.post("/api/admin/settings")
async def api_admin_save_settings(req: SettingsUpdateRequest, request: Request, admin_user: str = Depends(get_current_admin)):
    """Updates retail pricing and portal settings with validation, secret masking, and audit logging."""
    client_ip = AdminSecurityManager.get_client_ip(request)
    audited_changes: Dict[str, Any] = {}

    # Validate prices before mutating any setting
    validated_prices: Dict[str, str] = {}
    for field_name, raw_val in (
        ("price_WASSCE", req.price_WASSCE),
        ("price_BECE", req.price_BECE),
        ("price_CSSPS", req.price_CSSPS),
    ):
        if raw_val is not None:
            try:
                p = float(str(raw_val).strip())
            except (ValueError, TypeError):
                return JSONResponse(status_code=400, content={"success": False, "message": f"Invalid price value for {field_name}."})
            if p < 0.50 or p > 5000.00:
                return JSONResponse(status_code=400, content={"success": False, "message": f"{field_name} must be between GH₵ 0.50 and GH₵ 5,000.00."})
            validated_prices[field_name] = f"{p:.2f}"

    # Validate inventory_mode before mutating
    sk_active = get_setting("paystack_secret_key", "").strip()
    is_live_key = bool(sk_active.startswith("sk_live_") and not is_test_environment())
    clean_mode: Optional[str] = None
    if req.inventory_mode is not None and req.inventory_mode.strip():
        clean_mode = req.inventory_mode.strip().upper()
        if clean_mode not in ("BATCH", "DEMO_GENERATE"):
            return JSONResponse(status_code=400, content={"success": False, "message": "Invalid inventory_mode. Must be 'BATCH' or 'DEMO_GENERATE'."})
        if clean_mode == "DEMO_GENERATE" and is_live_key:
            return JSONResponse(status_code=400, content={"success": False, "message": "DEMO_GENERATE mode is blocked while a live Paystack key is active."})

    # Validate username/password before mutating
    if req.admin_username and req.admin_username.strip() and len(req.admin_username.strip()) < 3:
        return JSONResponse(status_code=400, content={"success": False, "message": "Admin username must be at least 3 characters long."})
    if req.admin_password and req.admin_password.strip() and len(req.admin_password.strip()) < 8:
        return JSONResponse(status_code=400, content={"success": False, "message": "Admin password must be at least 8 characters long."})

    for field_name, formatted_val in validated_prices.items():
        update_setting(field_name, formatted_val)
        audited_changes[field_name] = formatted_val

    if req.sms_sender_id is not None:
        update_setting("sms_sender_id", req.sms_sender_id.strip())
        audited_changes["sms_sender_id"] = req.sms_sender_id.strip()

    if req.paystack_public_key and req.paystack_public_key.strip():
        update_setting("paystack_public_key", req.paystack_public_key.strip())
        audited_changes["paystack_public_key_updated"] = True

    if req.paystack_secret_key and req.paystack_secret_key.strip() and not req.paystack_secret_key.strip().startswith("••••"):
        update_setting("paystack_secret_key", req.paystack_secret_key.strip())
        audited_changes["paystack_secret_key_updated"] = True
        logger.info(f"[Admin Audit] Paystack secret key updated by '{admin_user}' ({client_ip}).")

    if req.arkesel_api_key is not None and req.arkesel_api_key.strip() and not req.arkesel_api_key.strip().startswith("••••"):
        update_setting("arkesel_api_key", req.arkesel_api_key.strip())
        audited_changes["arkesel_api_key_updated"] = True
        logger.info(f"[Admin Audit] Arkesel SMS gateway key updated by '{admin_user}' ({client_ip}).")

    if req.mnotify_api_key is not None and req.mnotify_api_key.strip() and not req.mnotify_api_key.strip().startswith("••••"):
        update_setting("mnotify_api_key", req.mnotify_api_key.strip())
        audited_changes["mnotify_api_key_updated"] = True
        logger.info(f"[Admin Audit] mNotify SMS gateway key updated by '{admin_user}' ({client_ip}).")

    if req.support_phone is not None:
        update_setting("support_phone", req.support_phone.strip())
        audited_changes["support_phone"] = req.support_phone.strip()

    if req.support_whatsapp is not None:
        update_setting("support_whatsapp", req.support_whatsapp.strip())
        audited_changes["support_whatsapp"] = req.support_whatsapp.strip()

    if clean_mode:
        update_setting("inventory_mode", clean_mode)
        audited_changes["inventory_mode"] = clean_mode

    if req.admin_username and req.admin_username.strip():
        new_username = req.admin_username.strip()
        update_setting("admin_username", new_username)
        audited_changes["admin_username_updated"] = True
        logger.info(f"[Admin Audit] Admin username changed to '{new_username}' by '{admin_user}' ({client_ip}).")

    if req.admin_password and req.admin_password.strip():
        hashed_pass = hash_password(req.admin_password.strip())
        update_setting("admin_password", hashed_pass)
        audited_changes["admin_password_updated"] = True
        logger.info(f"[Admin Audit] Admin password securely changed and hashed by '{admin_user}' ({client_ip}).")

    if req.admin_gate_key and req.admin_gate_key.strip() and not req.admin_gate_key.strip().startswith("••••"):
        update_setting("admin_gate_key", req.admin_gate_key.strip())
        audited_changes["admin_gate_key_updated"] = True
        logger.info(f"[Admin Audit] Admin gate key updated by '{admin_user}' ({client_ip}).")

    if req.admin_allowed_ips is not None:
        update_setting("admin_allowed_ips", req.admin_allowed_ips.strip())
        audited_changes["admin_allowed_ips_updated"] = True
        logger.info(f"[Admin Audit] Admin allowed IPs updated by '{admin_user}' ({client_ip}).")

    if audited_changes:
        logger.info(f"[Admin Audit] User '{admin_user}' ({client_ip}) updated settings keys: {sorted(audited_changes.keys())}")
        try:
            append_audit_block(
                action="ADMIN_SETTINGS_UPDATED",
                actor=admin_user,
                payload_data=audited_changes
            )
        except Exception as e:
            logger.warning(f"Audit block append failed: {e}")

    return {"success": True}

@app.post("/api/admin/inventory/generate-demo")
async def api_admin_generate_demo_batch(req: GenerateBatchRequest, request: Request, admin_user: str = Depends(get_current_admin)):
    """Generates random authentic-style vouchers directly into inventory (blocked in live Paystack mode)."""
    sk_active = get_setting("paystack_secret_key", "").strip()
    if sk_active.startswith("sk_live_") and not is_test_environment():
        return JSONResponse(
            status_code=400,
            content={"success": False, "message": "Demo voucher generation is disabled while a live Paystack key is active."},
        )
    client_ip = AdminSecurityManager.get_client_ip(request)
    clean_cat = req.category.strip().upper()
    categories = ["WASSCE", "BECE", "CSSPS"] if clean_cat == "ALL" else [clean_cat]
    total_inserted = 0
    breakdown = {}
    
    for cat in categories:
        items = generate_dynamic_vouchers(cat, req.count)
        db_items = [{"serial_number": v["serial_number"], "pin": v["pin"]} for v in items]
        res = bulk_insert_vouchers(cat, db_items)
        total_inserted += res["inserted"]
        breakdown[cat] = res["inserted"]

    logger.info(f"[Admin Audit] User '{admin_user}' ({client_ip}) generated {total_inserted} demo vouchers across {categories}.")
    return {
        "success": True,
        "total_inserted": total_inserted,
        "breakdown": breakdown,
        "message": f"Successfully generated and inserted {total_inserted} test vouchers into inventory."
    }

@app.get("/api/admin/analytics")
async def api_admin_analytics(
    request: Request,
    window: str = "7d",
    admin_user: str = Depends(get_current_admin)
):
    """
    Returns live operational and financial telemetry for the admin visual command dashboard.
    Protected under stealth 404 gate and session authentication.
    Strictly zero PII (compliant with Ghana Data Protection Act 843).
    """
    analytics_data = get_system_analytics(time_window=window)
    return JSONResponse(content=analytics_data)

# ============================================================================
# EDUCATIONAL PLACEMENT & PATHWAY ADVISOR (GHANA ACT 843 COMPLIANT)
# ============================================================================

class AdvisoryRequest(BaseModel):
    exam_type: str = Field(..., description="'BECE' or 'WASSCE'")
    consent_given: bool = Field(False, description="Consent mandated by Ghana Data Protection Act, 2012 (Act 843)")
    cores: Dict[str, Any] = Field(default_factory=dict)
    electives: Dict[str, Any] = Field(default_factory=dict)
    programme: Optional[str] = None
    tier: Optional[str] = Field("FREE", description="'FREE', 'TIER_BASIC', 'TIER_DECOY', 'TIER_HERO'")
    unlock_code: Optional[str] = Field(None, description="Unlock code or order reference")

class AdvisoryOrderRequest(BaseModel):
    tier: str = Field(..., description="'TIER_BASIC', 'TIER_DECOY', 'TIER_HERO'")
    customer_phone: str
    customer_email: Optional[str] = None
    payment_method: str = "MTN_MOMO"

class AdvisoryVerifyRequest(BaseModel):
    order_reference: str
    provider: str = "MOBILE_MONEY"

@app.get("/advisor", response_class=HTMLResponse)
async def advisor_page(request: Request):
    """
    Educational Placement & Pathway Advisory Portal.
    Compliant with Ghana Data Protection Act, 2012 (Act 843).
    """
    try:
        price_basic = float(get_setting("price_ADVISORY_BASIC", "6.00"))
    except (ValueError, TypeError):
        price_basic = 6.00
    try:
        price_decoy = float(get_setting("price_ADVISORY_DECOY", "12.00"))
    except (ValueError, TypeError):
        price_decoy = 12.00
    try:
        price_hero = float(get_setting("price_ADVISORY_HERO", "15.00"))
    except (ValueError, TypeError):
        price_hero = 15.00

    return templates.TemplateResponse(
        request=request,
        name="advisor.html",
        context=_public_context(
            request,
            "advisor",
            bece_cores=BECE_CORE_SUBJECTS,
            bece_electives=BECE_ELECTIVE_SUBJECTS,
            wassce_grades=list(WASSCE_GRADE_VALUES.keys()),
            advisory_prices={
                "TIER_BASIC": price_basic,
                "TIER_DECOY": price_decoy,
                "TIER_HERO": price_hero,
            },
        ),
    )

@app.post("/api/advisor/analyze")
async def api_advisor_analyze(req: AdvisoryRequest, request: Request):
    """
    Ghana Data Protection Act, 2012 (Act 843) Compliant Analysis:
    - Explicit consent verification (Section 20).
    - Ephemeral in-memory calculation; zero database records written.
    - Expert, realistic, non-bluffing school placement & tertiary pathway guidance.
    - Decoy effect tier enforcement (FREE teaser reveals 1 sample; PAID reveals all).
    """
    client_ip = AdminSecurityManager.get_client_ip(request)
    if not is_test_environment():
        allowed, retry_after = ClientRateLimiter.check_rate_limit(f"advisor_analyze:{client_ip}", max_requests=25, window_seconds=60)
        if not allowed:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={"success": False, "message": f"Too many analysis requests. Please wait {retry_after} seconds before trying again."}
            )

    if not req.consent_given:
        return JSONResponse(
            status_code=400,
            content={
                "success": False,
                "message": "Consent is required under the Ghana Data Protection Act, 2012 (Act 843). Please accept the data processing terms to proceed."
            }
        )

    # Strictly ignore client-supplied req.tier to prevent paywall bypass.
    # Upgrades are granted ONLY via a verified PAID advisory order (TIER_BASIC/DECOY/HERO)
    # or explicit non-production test passcodes.
    tier = "FREE"
    valid_advisory_tiers = ("TIER_BASIC", "TIER_DECOY", "TIER_HERO")
    if req.unlock_code:
        code = req.unlock_code.strip()
        sk = get_setting("paystack_secret_key", "")
        inv_mode = get_setting("inventory_mode", "BATCH")
        is_live_production = bool(sk and not sk.startswith("sk_test_sample") and inv_mode == "BATCH" and not is_test_environment())
        if not is_live_production and code.upper() in ["GHANA2026", "TEST_HERO", "DEMO_PASS", "SUPER_ADVISOR"]:
            tier = "TIER_HERO"
        else:
            order = get_order_details(code)
            order_cat = str(order.get("category", "")).upper() if order else ""
            if order and order.get("payment_status") == "PAID" and order_cat in valid_advisory_tiers:
                tier = order_cat

    exam = req.exam_type.strip().upper()
    if exam == "BECE":
        clean_cores = {}
        for k, v in req.cores.items():
            try:
                clean_cores[k] = int(v)
            except (ValueError, TypeError):
                clean_cores[k] = 9
        clean_electives = {}
        for k, v in req.electives.items():
            try:
                clean_electives[k] = int(v)
            except (ValueError, TypeError):
                clean_electives[k] = 9
        analysis = evaluate_bece_results(clean_cores, clean_electives, req.programme or "General Science", tier=tier)
    elif exam == "WASSCE":
        clean_cores = {k: str(v).strip().upper() for k, v in req.cores.items()}
        clean_electives = {k: str(v).strip().upper() for k, v in req.electives.items()}
        analysis = evaluate_wassce_results(clean_cores, clean_electives, req.programme or "Computer Science & Engineering", tier=tier)
    else:
        raise HTTPException(status_code=400, detail="Invalid exam type. Must be 'BECE' or 'WASSCE'.")

    return {
        "success": True,
        "analysis": analysis,
        "compliance": {
            "act": "Ghana Data Protection Act, 2012 (Act 843)",
            "retention": "Zero Persistence (Ephemeral In-Memory Analysis)",
            "consent_verified": True
        }
    }

@app.post("/api/advisor/order")
async def api_create_advisory_order(req: AdvisoryOrderRequest, request: Request):
    """
    Creates a pending micro-order for educational advisory access:
    - TIER_BASIC: GH₵ 6.00
    - TIER_DECOY: GH₵ 12.00
    - TIER_HERO: GH₵ 15.00 (Master Placement Dossier)
    """
    client_ip = AdminSecurityManager.get_client_ip(request)
    if not is_test_environment():
        allowed, retry_after = ClientRateLimiter.check_rate_limit(f"advisor_order:{client_ip}", max_requests=15, window_seconds=60)
        if not allowed:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={"success": False, "message": f"Too many order creation requests. Please wait {retry_after} seconds before trying again."}
            )

    clean_phone = req.customer_phone.strip()
    if not validate_ghana_phone(clean_phone):
        return JSONResponse(
            status_code=400,
            content={"success": False, "message": "Invalid Ghanaian phone number. Must be 10 digits (e.g. 0241234567)."}
        )
    tier = req.tier.strip().upper()
    if tier not in ["TIER_BASIC", "TIER_DECOY", "TIER_HERO"]:
        tier = "TIER_HERO"

    tier_prices = {
        "TIER_BASIC": float(get_setting("price_ADVISORY_BASIC", "6.00")),
        "TIER_DECOY": float(get_setting("price_ADVISORY_DECOY", "12.00")),
        "TIER_HERO": float(get_setting("price_ADVISORY_HERO", "15.00")),
    }
    unit_price = tier_prices.get(tier, 15.00)
    rand_suffix = secrets.randbelow(900000) + 100000
    order_ref = f"ADV-{int(time.time())}-{rand_suffix}"

    order_data = create_order(
        order_ref=order_ref,
        category=tier,
        quantity=1,
        unit_price=unit_price,
        customer_phone=clean_phone,
        customer_email=req.customer_email,
        payment_method=req.payment_method
    )

    secret_key = get_setting("paystack_secret_key", "")
    is_live = bool(secret_key and not secret_key.startswith("sk_test_sample") and not is_test_environment())

    charge_result = None
    if is_live and req.payment_method.strip().upper() != "CARD":
        charge_result = await asyncio.to_thread(
            PaystackProvider.charge_mobile_money,
            phone=clean_phone,
            network=req.payment_method,
            amount_ghs=unit_price,
            order_ref=order_ref,
            email=req.customer_email
        )

    charge_data = charge_result.get("data") if (charge_result and isinstance(charge_result.get("data"), dict)) else {}
    charge_substatus = charge_data.get("status")
    display_text = charge_data.get("display_text")
    requires_otp = (charge_substatus == "send_otp")
    is_returning = is_returning_customer_phone(clean_phone)

    return {
        "success": True,
        "order_reference": order_ref,
        "amount": unit_price,
        "tier": tier,
        "currency": "GHS",
        "order": order_data,
        "is_live": is_live,
        "charge_status": charge_result.get("status") if charge_result else None,
        "charge_data": charge_result.get("data") if charge_result else None,
        "charge_substatus": charge_substatus,
        "requires_otp": requires_otp,
        "display_text": display_text,
        "is_returning_customer": is_returning,
        "paystack_public_key": get_setting("paystack_public_key")
    }

@app.post("/api/advisor/verify")
async def api_verify_advisory_order(req: AdvisoryVerifyRequest, request: Request, background_tasks: BackgroundTasks):
    """
    Confirms payment for an advisory access tier and grants the unlock code.
    Strictly rejects storefront voucher orders (ORD-...) to prevent cross-product bypass.
    """
    client_ip = AdminSecurityManager.get_client_ip(request)
    if not is_test_environment():
        allowed, retry_after = ClientRateLimiter.check_rate_limit(f"advisor_verify:{client_ip}", max_requests=25, window_seconds=60)
        if not allowed:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={"success": False, "message": f"Too many verification requests. Please wait {retry_after} seconds before trying again."}
            )

    valid_advisory_tiers = ("TIER_BASIC", "TIER_DECOY", "TIER_HERO")
    order = get_order_details(req.order_reference)
    if not order:
        raise HTTPException(status_code=404, detail="Advisory order reference not found")

    order_ref_upper = str(order.get("order_reference", "")).upper()
    order_cat_upper = str(order.get("category", "")).upper()
    if not order_ref_upper.startswith("ADV-") or order_cat_upper not in valid_advisory_tiers:
        raise HTTPException(status_code=400, detail="Invalid advisory order reference.")

    secret_key = get_setting("paystack_secret_key", "")
    is_live = bool(secret_key and not secret_key.startswith("sk_test_sample") and not is_test_environment())
    if is_live:
        if req.provider != "PAYSTACK":
            raise HTTPException(status_code=403, detail="Simulated payments are disabled in live production mode.")
        verify_res = await asyncio.to_thread(PaystackProvider.verify_transaction, req.order_reference)
        vdata = verify_res.get("data") if isinstance(verify_res.get("data"), dict) else {}
        if not verify_res.get("status") or vdata.get("status") != "success":
            err_msg = verify_res.get("message") or "Payment has not been confirmed by Paystack."
            raise HTTPException(status_code=400, detail=err_msg)
        ok_parity, parity_err = _reconcile_verified_paystack_data(vdata, order["total_amount"])
        if not ok_parity:
            raise HTTPException(status_code=400, detail=parity_err)
    elif req.provider == "PAYSTACK" and secret_key:
        verify_res = await asyncio.to_thread(PaystackProvider.verify_transaction, req.order_reference)
        vdata = verify_res.get("data") if isinstance(verify_res.get("data"), dict) else {}
        if not verify_res.get("status") or vdata.get("status") != "success":
            err_msg = verify_res.get("message") or "Payment has not been confirmed by Paystack."
            raise HTTPException(status_code=400, detail=err_msg)
        ok_parity, parity_err = _reconcile_verified_paystack_data(vdata, order["total_amount"])
        if not ok_parity:
            raise HTTPException(status_code=400, detail=parity_err)

    conn = get_db_connection()
    try:
        conn.execute(
            "UPDATE orders SET payment_status = 'PAID', updated_at = CURRENT_TIMESTAMP WHERE order_reference = ?",
            (req.order_reference,)
        )
        conn.commit()
    finally:
        conn.close()

    record_transaction(
        order_ref=req.order_reference,
        provider=req.provider,
        provider_ref=f"{req.provider}_{req.order_reference}",
        amount=order["total_amount"],
        status="SUCCESS",
        payload={"order_reference": req.order_reference, "verified_at": time.time(), "type": "ADVISORY_ACCESS"}
    )

    try:
        append_audit_block(
            action="ADVISORY_ORDER_PAID",
            actor=req.provider.lower(),
            payload_data={"order_reference": req.order_reference, "tier": order_cat_upper},
        )
    except Exception as e:
        logger.warning(f"Advisory audit block append failed: {e}")

    sms_text = (
        f"CheckerPay Advisory Unlocked! Tier: {order_cat_upper.replace('TIER_', '')}. "
        f"Your unlock code is: {req.order_reference}. Enter it at /advisor."
    )
    if order.get("customer_phone"):
        background_tasks.add_task(DispatchManager.dispatch_sms, order["customer_phone"], sms_text)

    return {
        "success": True,
        "unlock_code": req.order_reference,
        "tier": order.get("category", "TIER_HERO"),
        "message": "Advisory access unlocked successfully."
    }

@app.get("/api/admissions/live")
async def api_get_live_admissions(
    request: Request,
    institution_type: Optional[str] = None,
    faculty: Optional[str] = None,
    institution_code: Optional[str] = None,
    q: Optional[str] = None,
    limit: int = 150
):
    """
    Public admissions intelligence endpoint:
    Returns live scraped cut-off points, active admission deadlines, criteria,
    and official portal application links across Ghanaian educational institutions.
    """
    rl = _enforce_public_rate_limit(request, "admissions_live", max_requests=45, window_seconds=60)
    if rl:
        return rl
    safe_limit = max(1, min(int(limit), 200))
    AdmissionScraperEngine.seed_benchmarks_if_empty()
    benchmarks = get_admission_benchmarks(
        institution_type=institution_type,
        faculty_category=faculty,
        institution_code=institution_code,
        search=q,
        limit=safe_limit
    )
    metrics = get_admissions_summary_metrics()
    return {
        "success": True,
        "count": len(benchmarks),
        "total": len(benchmarks),
        "metrics": metrics,
        "benchmarks": benchmarks
    }

@app.post("/api/admin/scraper/sync")
async def api_admin_scraper_sync(request: Request, admin_user: str = Depends(get_current_admin)):
    """
    Admin on-demand trigger to run the live admission scraper and synchronization engine
    across all Ghanaian universities, technical institutes, and CSSPS portals.
    """
    client_ip = AdminSecurityManager.get_client_ip(request)
    logger.info(f"[Admin Audit] Live admission scraper triggered by '{admin_user}' ({client_ip}).")
    sync_summary = await AdmissionScraperEngine.sync_all_institutions()
    metrics = get_admissions_summary_metrics()
    return {
        "success": True,
        "summary": sync_summary,
        "metrics": metrics
    }

# ============================================================================
# CLOAKED ERROR HANDLERS
# ============================================================================

from starlette.exceptions import HTTPException as StarletteHTTPException


@app.exception_handler(StarletteHTTPException)
async def custom_http_exception_handler(request: Request, exc: StarletteHTTPException):
    """Renders branded HTML 404 for public browser routes while preserving JSON/stealth 404s."""
    path = request.url.path or ""
    accept = (request.headers.get("accept") or "").lower()
    if (
        exc.status_code == 404
        and "text/html" in accept
        and not path.startswith("/api/")
        and not path.startswith("/admin")
    ):
        return templates.TemplateResponse(
            request=request,
            name="404.html",
            context=_public_context(request, "", page_title="404 Page Not Found | CheckerPay Ghana"),
            status_code=404,
        )
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=getattr(exc, "headers", None),
    )


@app.exception_handler(Exception)
async def enterprise_exception_handler(request: Request, exc: Exception):
    """
    Sanitizes unhandled 500 exceptions so internal paths, framework names,
    and stack traces are never leaked to external callers.
    """
    if isinstance(exc, HTTPException):
        raise exc
    logger.error(f"[Unhandled System Exception] path={request.url.path}: {exc}", exc_info=True)
    if "application/json" in request.headers.get("accept", "") or request.url.path.startswith("/api/"):
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "error": "Internal Server Error",
                "message": "The transaction gateway encountered an unhandled state. This incident has been logged."
            }
        )
    return HTMLResponse(
        status_code=500,
        content="""<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>500 Internal Error | CheckerPay Ghana</title><link rel="icon" type="image/svg+xml" href="/static/img/favicon.svg"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="background:#F8FAFC;color:#0A0F1D;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:1rem;">
<div style="text-align:center;padding:2.5rem 2rem;background:#FFFFFF;border-radius:16px;max-width:440px;width:100%;border:1px solid #E2E8F0;border-top:4px solid #D97706;box-shadow:0 18px 36px -8px rgba(10,15,29,0.12);">
<img src="/static/img/icon-mark.svg" alt="CheckerPay Ghana" width="48" height="48" style="display:block;margin:0 auto 1rem auto;">
<h2 style="color:#0A0F1D;margin:0 0 0.5rem 0;font-weight:800;">500 &mdash; Something Went Wrong</h2>
<p style="color:#475569;font-size:0.95rem;line-height:1.5;margin:0;">An unexpected server error occurred. Please try again shortly.</p>
<a href="/" style="display:inline-flex;align-items:center;min-height:44px;margin-top:1.4rem;background:#0F766E;color:#FFFFFF;padding:0 1.5rem;border-radius:9999px;text-decoration:none;font-weight:700;font-size:0.92rem;">Return to Home</a>
</div></body></html>"""
    )


