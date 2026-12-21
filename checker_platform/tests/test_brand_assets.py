"""
Brand Reinvention & Visual Asset Ecosystem Integrity Tests (v2026.20).
Guards against:
- Legacy AggreGate brand leaks returning to active templates, SVGs, CSS, or JS
- Broken/missing /static/ asset routes referenced by templates
- Missing docs/brand deliverables or assets/ directory hierarchy
- Public exposure of /admin or forbidden floating pill badges above headings
"""

import os
import re
import tempfile
import unittest
from pathlib import Path
from fastapi.testclient import TestClient

if "CHECKER_DB_PATH" not in os.environ:
    _tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    _tmp.close()
    os.environ["CHECKER_DB_PATH"] = _tmp.name

from checker_platform.main import app
from checker_platform.database import init_db

ROOT = Path(__file__).resolve().parent.parent.parent
APP_DIR = ROOT / "checker_platform"


class TestBrandReinventionIntegrity(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        init_db()
        cls.client = TestClient(app)

    def test_zero_legacy_aggregate_brand_leaks(self):
        """No active template, stylesheet, JS, or SVG should reference the retired 'AggreGate' brand."""
        targets = (
            list((APP_DIR / "templates").glob("*.html"))
            + list((APP_DIR / "static" / "img").rglob("*.svg"))
            + list((APP_DIR / "static" / "css").glob("*.css"))
            + list((APP_DIR / "static" / "js").glob("*.js"))
        )
        # Case-sensitive check for legacy brand casing 'AggreGate'
        leaks = []
        for path in targets:
            txt = path.read_text(encoding="utf-8", errors="ignore")
            if "AggreGate" in txt:
                leaks.append(str(path.relative_to(ROOT)))
        self.assertEqual(leaks, [], f"Legacy 'AggreGate' brand leaks found: {leaks}")

    def test_static_brand_assets_serve_200(self):
        """All key synced brand, CSS, manifest, product, illustration, and photo assets return 200 OK."""
        paths = [
            "/favicon.ico",
            "/static/site.webmanifest",
            "/static/css/tokens.css",
            "/static/css/style.css",
            "/static/css/advisor.css",
            "/static/css/admin.css",
            "/static/img/logo.svg",
            "/static/img/logo-full-light.svg",
            "/static/img/logo-full-dark.svg",
            "/static/img/logo-secondary.svg",
            "/static/img/logo-compact.svg",
            "/static/img/logo-mono-black.svg",
            "/static/img/logo-symbol.svg",
            "/static/img/icon-mark.svg",
            "/static/img/favicon.svg",
            "/static/img/favicon-square.png",
            "/static/img/favicon-512.png",
            "/static/img/apple-touch-icon.png",
            "/static/img/og-card.png",
            "/static/img/smart-loader.svg",
            "/static/img/voucher-slip-header.svg",
            "/static/img/products/card-wassce.svg",
            "/static/img/products/card-bece.svg",
            "/static/img/products/card-cssps.svg",
            "/static/img/illustrations/step-pick-exam.svg",
            "/static/img/illustrations/step-momo-pay.svg",
            "/static/img/illustrations/step-instant-pin.svg",
            "/static/img/illustrations/pathway-advisor-visual.svg",
            "/static/img/illustrations/privacy-shield-act843.svg",
            "/static/img/illustrations/official-portals-guide.svg",
            "/static/img/illustrations/lookup-empty.svg",
            "/static/img/illustrations/error-404.svg",
            "/static/img/illustrations/admin-no-orders.svg",
            "/static/img/patterns/checkerpay-kente-grid.svg",
            "/static/img/photography/ghana-student-mobile-results.webp",
            "/static/img/photography/ghana-parent-student-planning.webp",
        ]
        for url in paths:
            res = self.client.get(url)
            self.assertEqual(res.status_code, 200, f"Asset failed: {url} ({res.status_code})")
            self.assertGreater(len(res.content), 100, f"Asset unexpectedly tiny: {url}")

    def test_brand_asset_ecosystem_and_docs_exist(self):
        """Canonical assets/ tree, backup, print PDF, and all 6 brand docs must exist."""
        required_files = [
            ROOT / "assets" / "legacy-backup" / "static-img" / "logo.svg",
            ROOT / "assets" / "brand" / "logos" / "checkerpay-logo-print-sheet.pdf",
            ROOT / "assets" / "brand" / "colors" / "brand-tokens.json",
            ROOT / "assets" / "brand" / "colors" / "brand-tokens.css",
            ROOT / "assets" / "brand" / "typography" / "typography-scale.json",
            ROOT / "assets" / "brand" / "brand-guidelines" / "brand-overview-poster.png",
            ROOT / "assets" / "marketing" / "email" / "voucher-receipt-template.html",
            ROOT / "docs" / "BRAND_DISCOVERY_AND_CREATIVE_RESEARCH.md",
            ROOT / "docs" / "CREATIVE_DIRECTION.md",
            ROOT / "docs" / "LOGO_DESIGN_AND_USAGE.md",
            ROOT / "docs" / "BRAND_DESIGN_SYSTEM.md",
            ROOT / "docs" / "BRAND_ASSET_LIBRARY.md",
            ROOT / "docs" / "BRAND_GUIDELINES.md",
        ]
        for f in required_files:
            self.assertTrue(f.exists() and f.stat().st_size > 0, f"Missing or empty deliverable: {f}")

        # Verify PDF magic bytes
        pdf = ROOT / "assets" / "brand" / "logos" / "checkerpay-logo-print-sheet.pdf"
        self.assertEqual(pdf.read_bytes()[:4], b"%PDF")

    def test_public_pages_have_no_admin_links_or_hero_pills(self):
        """Public pages must not leak /admin links or floating pill classes above headings."""
        for route in ["/", "/lookup", "/advisor", "/guides", "/faq", "/about", "/terms", "/privacy", "/delivery-returns"]:
            res = self.client.get(route)
            self.assertEqual(res.status_code, 200, f"Route failed: {route}")
            self.assertNotIn('href="/admin', res.text, f"Public route leaks /admin link: {route}")
            self.assertIsNone(
                re.search(r'class="[^"]*(?:hero-pill|hero-telemetry-badge|sovereign-banner)[^"]*"', res.text),
                f"Forbidden pill/banner class found on {route}",
            )


if __name__ == "__main__":
    unittest.main()
