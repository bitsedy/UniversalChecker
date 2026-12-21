"""
Integration tests for CheckerPay Ghana FastAPI application endpoints
"""

import unittest
import os
import tempfile
from fastapi.testclient import TestClient

temp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
temp_db_path = temp_db.name
temp_db.close()
os.environ["CHECKER_DB_PATH"] = temp_db_path

from checker_platform.main import app
from checker_platform.database import init_db, bulk_insert_vouchers

class TestApiEndpoints(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        init_db()
        # Seed test inventory
        vouchers = [
            {"serial_number": "API_WSC_001", "pin": "847192847192"},
            {"serial_number": "API_WSC_002", "pin": "918273645102"},
            {"serial_number": "API_CSSPS_001", "pin": "7192837482"},
        ]
        bulk_insert_vouchers("WASSCE", vouchers[:2])
        bulk_insert_vouchers("CSSPS", vouchers[2:])
        bulk_insert_vouchers("BECE", [{"serial_number": "API_BEC_001", "pin": "998877665544"}])
        cls.client = TestClient(app)

    def test_storefront_get(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("CheckerPay Ghana", response.text)
        self.assertIn("WASSCE", response.text)
        self.assertIn("CSSPS", response.text)

    def test_favicon_get(self):
        response = self.client.get("/favicon.ico")
        self.assertEqual(response.status_code, 200)
        self.assertIn("image/x-icon", response.headers.get("content-type", ""))

    def test_canonical_strips_query_and_consolidates_feedback(self):
        res_q = self.client.get("/lookup?q=0241234567&utm_source=test")
        self.assertEqual(res_q.status_code, 200)
        self.assertIn('<link rel="canonical" href="http://testserver/lookup">', res_q.text)
        self.assertNotIn("0241234567", res_q.text.split('<link rel="canonical"')[1].split(">")[0])

        res_fb = self.client.get("/feedback")
        self.assertEqual(res_fb.status_code, 200)
        self.assertIn('<link rel="canonical" href="http://testserver/faq">', res_fb.text)

    def test_lookup_page_get(self):
        response = self.client.get("/lookup")
        self.assertEqual(response.status_code, 200)
        self.assertIn("Retrieve Lost Result Checker", response.text)

    def test_guides_page_get(self):
        response = self.client.get("/guides")
        self.assertEqual(response.status_code, 200)
        self.assertIn("The 10 vs 12-Digit Index Rule", response.text)
        self.assertIn("The 3-Check Limit & Index Binding", response.text)

    def test_admin_page_unauthorized(self):
        response = self.client.get("/admin")
        self.assertEqual(response.status_code, 401)

    def test_admin_page_authorized(self):
        response = self.client.get("/admin", auth=("admin", "ghana2026"))
        self.assertEqual(response.status_code, 200)
        self.assertIn("Merchant Inventory & Operations", response.text)

    def test_api_catalog(self):
        response = self.client.get("/api/catalog")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("WASSCE", data)
        self.assertIn("CSSPS", data)
        self.assertGreaterEqual(data["WASSCE"]["available_stock"], 2)

    def test_end_to_end_purchase_flow(self):
        # 1. Create order
        order_payload = {
            "category": "WASSCE",
            "quantity": 1,
            "customer_phone": "024 123 4567",
            "customer_email": "candidate@waec.gh",
            "payment_method": "MOMO_MTN"
        }
        res_create = self.client.post("/api/orders/create", json=order_payload)
        self.assertEqual(res_create.status_code, 200)
        create_data = res_create.json()
        self.assertTrue(create_data["success"])
        order_ref = create_data["order"]["order_reference"]
        self.assertIn("*170#", create_data["payment_prompt"]["manual_steps"])

        # 2. Verify payment (Simulate MoMo approval)
        verify_payload = {
            "order_reference": order_ref,
            "provider": "MOMO_SIMULATOR"
        }
        res_verify = self.client.post("/api/orders/verify", json=verify_payload)
        self.assertEqual(res_verify.status_code, 200)
        verify_data = res_verify.json()
        self.assertTrue(verify_data["success"])
        self.assertEqual(len(verify_data["fulfillment"]["cards"]), 1)
        card = verify_data["fulfillment"]["cards"][0]
        self.assertIn("serial_number", card)
        self.assertIn("pin", card)
        self.assertEqual(card["category"], "WASSCE")
        self.assertEqual(verify_data["fulfillment"]["portal_url"], "https://ghana.waecdirect.org")
        self.assertEqual(verify_data["fulfillment"]["portal_name"], "Official WAEC WASSCE Checking Portal")

        # 3. Lookup order via self-service
        res_lookup = self.client.get(f"/lookup?q={order_ref}")
        self.assertEqual(res_lookup.status_code, 200)
        self.assertIn(order_ref, res_lookup.text)
        self.assertIn(card["serial_number"], res_lookup.text)

        # 4. Lookup order via API
        res_api_order = self.client.get(f"/api/orders/{order_ref}")
        self.assertEqual(res_api_order.status_code, 200)
        api_order_data = res_api_order.json()
        self.assertEqual(api_order_data["payment_status"], "PAID")
        self.assertEqual(len(api_order_data["vouchers"]), 1)

    def test_bece_specific_redirect_portal(self):
        # Test BECE routes specifically to eresults.waecgh.org
        res = self.client.post("/api/orders/create", json={
            "category": "BECE",
            "quantity": 1,
            "customer_phone": "054 999 8888",
            "payment_method": "MOMO_MTN"
        })
        order_ref = res.json()["order"]["order_reference"]
        verify = self.client.post("/api/orders/verify", json={"order_reference": order_ref, "provider": "MOMO_SIMULATOR"})
        f = verify.json()["fulfillment"]
        self.assertEqual(f["portal_url"], "https://eresults.waecgh.org")
        self.assertIn("BECE", f["portal_name"])

    def test_cssps_specific_redirect_portal(self):
        # Test CSSPS routes to cssps.gov.gh
        res = self.client.post("/api/orders/create", json={
            "category": "CSSPS",
            "quantity": 1,
            "customer_phone": "020 123 4567",
            "payment_method": "MOMO_TELECEL"
        })
        order_ref = res.json()["order"]["order_reference"]
        verify = self.client.post("/api/orders/verify", json={"order_reference": order_ref, "provider": "MOMO_SIMULATOR"})
        f = verify.json()["fulfillment"]
        self.assertEqual(f["portal_url"], "https://cssps.gov.gh")
        self.assertIn("CSSPS", f["portal_name"])

    def test_demo_batch_generate_api(self):
        # Without auth should fail
        unauth = self.client.post("/api/admin/inventory/generate-demo", json={"category": "WASSCE", "count": 5})
        self.assertEqual(unauth.status_code, 401)

        # With auth should succeed
        res = self.client.post("/api/admin/inventory/generate-demo", json={
            "category": "WASSCE",
            "count": 5
        }, auth=("admin", "ghana2026"))
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["total_inserted"], 5)

    def test_dynamic_demo_generation_mode(self):
        # Switch mode to DEMO_GENERATE with auth
        res = self.client.post("/api/admin/settings", json={
            "price_WASSCE": "22.00",
            "price_BECE": "18.00",
            "price_CSSPS": "15.00",
            "sms_sender_id": "CHECKER_GH",
            "inventory_mode": "DEMO_GENERATE"
        }, auth=("admin", "ghana2026"))
        self.assertEqual(res.status_code, 200)
        
        # Verify catalog reflects demo mode
        cat_res = self.client.get("/api/catalog")
        self.assertTrue(cat_res.json()["WASSCE"]["is_demo_mode"])

        # Order should succeed and mint unique random vouchers dynamically
        order_res = self.client.post("/api/orders/create", json={
            "category": "WASSCE",
            "quantity": 2,
            "customer_phone": "055 777 6655",
            "payment_method": "MOMO_MTN"
        })
        self.assertEqual(order_res.status_code, 200)
        order_data = order_res.json()
        self.assertTrue(order_data["success"])
        
        # Verify and complete purchase
        order_ref = order_data["order"]["order_reference"]
        verify = self.client.post("/api/orders/verify", json={
            "order_reference": order_ref,
            "provider": "MOMO_SIMULATOR"
        })
        cards = verify.json()["fulfillment"]["cards"]
        self.assertEqual(len(cards), 2)
        # Serials must be distinct
        self.assertNotEqual(cards[0]["serial_number"], cards[1]["serial_number"])
        self.assertTrue(cards[0]["serial_number"].startswith("WSC2026D"))

        # Switch back to BATCH mode
        self.client.post("/api/admin/settings", json={
            "price_WASSCE": "22.00",
            "price_BECE": "18.00",
            "price_CSSPS": "15.00",
            "sms_sender_id": "CHECKER_GH",
            "inventory_mode": "BATCH"
        }, auth=("admin", "ghana2026"))

    def test_admin_logout(self):
        """Verifies that the /admin/logout endpoint issues 401 with a fresh realm to discard cached auth."""
        res = self.client.get("/admin/logout")
        self.assertEqual(res.status_code, 401)
        self.assertIn("Logged Out", res.headers.get("WWW-Authenticate", ""))
        self.assertIn("Logged Out Successfully", res.text)

    def test_admin_security_headers(self):
        """Verifies that security headers are applied to prevent caching, sniffing, and clickjacking."""
        res = self.client.get("/admin", auth=("admin", "ghana2026"))
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.headers.get("X-Frame-Options"), "DENY")
        self.assertEqual(res.headers.get("X-Content-Type-Options"), "nosniff")
        self.assertIn("no-store", res.headers.get("Cache-Control", ""))

    def test_admin_password_hash_and_validation(self):
        """Verifies password length validation and PBKDF2 salted hashing."""
        from checker_platform.database import get_setting

        # 1. Reject password under 8 characters
        res_short = self.client.post("/api/admin/settings", json={
            "price_WASSCE": "22.00",
            "price_BECE": "18.00",
            "price_CSSPS": "15.00",
            "sms_sender_id": "CHECKER_GH",
            "admin_password": "short"
        }, auth=("admin", "ghana2026"))
        self.assertEqual(res_short.status_code, 400)
        self.assertIn("8 characters", res_short.json()["message"])

        # 2. Accept strong password and verify salted PBKDF2 hash stored
        strong_pass = "GhanaSecretPass2026!"
        res_ok = self.client.post("/api/admin/settings", json={
            "price_WASSCE": "22.00",
            "price_BECE": "18.00",
            "price_CSSPS": "15.00",
            "sms_sender_id": "CHECKER_GH",
            "admin_password": strong_pass
        }, auth=("admin", "ghana2026"))
        self.assertEqual(res_ok.status_code, 200)

        stored = get_setting("admin_password")
        self.assertTrue(stored.startswith("pbkdf2:sha256:100000$"))

        # 3. Verify login succeeds with new password
        res_login = self.client.get("/admin", auth=("admin", strong_pass))
        self.assertEqual(res_login.status_code, 200)

        # 4. Restore test suite password
        from checker_platform.main import hash_password
        from checker_platform.database import update_setting
        update_setting("admin_password", hash_password("ghana2026"))

    def test_admin_rate_limiter_lockout(self):
        """Verifies that 5 failed login attempts trigger a 429 Too Many Requests lockout."""
        from checker_platform.main import AdminSecurityManager
        AdminSecurityManager.reset()

        # 4 failed attempts should yield 401
        for i in range(4):
            res = self.client.get("/admin", auth=("admin", f"wrong_pass_{i}"))
            self.assertEqual(res.status_code, 401)

        # 5th failed attempt should trigger 401 and lock out
        res5 = self.client.get("/admin", auth=("admin", "wrong_pass_5"))
        self.assertEqual(res5.status_code, 401)

        # 6th attempt should now be blocked with 429 Too Many Requests
        res_locked = self.client.get("/admin", auth=("admin", "ghana2026"))
        self.assertEqual(res_locked.status_code, 429)
        self.assertIn("Too many failed login attempts", res_locked.json()["detail"])

        # Reset for subsequent tests
        AdminSecurityManager.reset()

    def test_browser_storefront_admin_click_redirects_to_login(self):
        """
        Verifies the user-reported issue:
        When a browser user clicks 'Admin Inventory' from the storefront, even if the browser
        still holds a cached HTTP Basic Auth header from a previous admin session on this device,
        they MUST NOT be automatically admitted to /admin. They must be redirected to /admin/login.
        """
        browser_headers = {
            "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        }
        # Request with cached Basic Auth header, simulating previous login in browser memory
        res = self.client.get("/admin", headers=browser_headers, auth=("admin", "ghana2026"), follow_redirects=False)
        self.assertEqual(res.status_code, 303)
        self.assertIn("/admin/login", res.headers.get("location", ""))

    def test_admin_login_page_renders(self):
        """Verifies the GET /admin/login page renders with sign-in form."""
        res = self.client.get("/admin/login")
        self.assertEqual(res.status_code, 200)
        self.assertIn("Merchant Admin Sign-In", res.text)
        self.assertIn("admin_login_form", res.text)
        self.assertIn("30-min auto-logout", res.text)

    def test_admin_login_submit_invalid_credentials(self):
        """Verifies failed login attempt returns 401 and error message."""
        res = self.client.post("/admin/login", data={"username": "admin", "password": "wrongpassword"})
        self.assertEqual(res.status_code, 401)
        self.assertIn("Invalid admin username or password", res.text)

    def test_admin_login_submit_valid_and_cookie_session_access(self):
        """
        Verifies successful login sets the admin_session cookie,
        and subsequent browser requests with that cookie can access /admin without Basic Auth.
        """
        browser_headers = {
            "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        }
        # 1. Submit login form
        res_login = self.client.post(
            "/admin/login",
            data={"username": "admin", "password": "ghana2026"},
            headers=browser_headers,
            follow_redirects=False
        )
        self.assertEqual(res_login.status_code, 303)
        self.assertEqual(res_login.headers.get("location"), "/admin")
        
        # Verify admin_session cookie is set
        session_cookie = res_login.cookies.get("admin_session")
        self.assertIsNotNone(session_cookie)

        # 2. Access /admin using the session cookie in browser (NO auth parameter!)
        cookie_client = TestClient(app)
        cookie_client.cookies.set("admin_session", session_cookie)
        res_admin = cookie_client.get(
            "/admin",
            headers=browser_headers
        )
        self.assertEqual(res_admin.status_code, 200)
        self.assertIn("Merchant Inventory & Operations", res_admin.text)

    def test_admin_logout_flow(self):
        """Verifies GET /admin/logout clears the session cookie and directs user to login."""
        from checker_platform.main import create_admin_session_token
        valid_token = create_admin_session_token("admin")
        
        logout_client = TestClient(app)
        logout_client.cookies.set("admin_session", valid_token)
        res = logout_client.get("/admin/logout")
        self.assertEqual(res.status_code, 401)
        self.assertIn("Logged Out Successfully", res.text)
        # Cookie deletion header should be present
        self.assertIn('admin_session=""', res.headers.get("set-cookie", ""))

    def test_admin_expired_and_tampered_session_cookies(self):
        """Verifies that expired (>30 min) or forged session cookies are rejected."""
        browser_headers = {
            "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            "accept": "text/html"
        }
        import time, hmac, hashlib
        from checker_platform.main import get_session_secret

        # 1. Expired session token (31 minutes ago)
        old_time = int(time.time()) - 1900
        payload = f"admin:{old_time}"
        secret = get_session_secret()
        sig = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
        expired_token = f"{payload}:{sig}"

        exp_client = TestClient(app)
        exp_client.cookies.set("admin_session", expired_token)
        res_expired = exp_client.get("/admin", headers=browser_headers, follow_redirects=False)
        self.assertEqual(res_expired.status_code, 303)
        self.assertIn("/admin/login", res_expired.headers.get("location", ""))

        # 2. Forged/tampered token
        tampered_token = "admin:9999999999:fake_forged_signature_hex"
        tamp_client = TestClient(app)
        tamp_client.cookies.set("admin_session", tampered_token)
        res_tampered = tamp_client.get("/admin", headers=browser_headers, follow_redirects=False)
        self.assertEqual(res_tampered.status_code, 303)
        self.assertIn("/admin/login", res_tampered.headers.get("location", ""))

    def test_order_submit_otp_and_resend_flow(self):
        """Verifies OTP submission and resend endpoints for first-time phone numbers."""
        # 1. Create order
        order_res = self.client.post("/api/orders/create", json={
            "category": "WASSCE",
            "quantity": 1,
            "customer_phone": "0249876543",
            "payment_method": "MOMO_MTN"
        })
        self.assertEqual(order_res.status_code, 200)
        order_data = order_res.json()
        ref = order_data["order"]["order_reference"]

        # 2. Resend OTP
        resend_res = self.client.post("/api/orders/resend-otp", json={
            "order_reference": ref
        })
        self.assertEqual(resend_res.status_code, 200)
        self.assertTrue(resend_res.json()["success"])

        # 3. Invalid OTP submission
        bad_otp_res = self.client.post("/api/orders/submit-otp", json={
            "order_reference": ref,
            "otp": "12"
        })
        self.assertEqual(bad_otp_res.status_code, 200)
        self.assertFalse(bad_otp_res.json()["success"])

        # 4. Valid OTP submission
        good_otp_res = self.client.post("/api/orders/submit-otp", json={
            "order_reference": ref,
            "otp": "123456"
        })
        self.assertEqual(good_otp_res.status_code, 200)
        self.assertTrue(good_otp_res.json()["success"])
        self.assertEqual(good_otp_res.json()["status"], "pay_offline")

    def test_is_returning_customer_detection(self):
        """Verifies detection of first-time vs returning phone numbers."""
        from checker_platform.database import is_returning_customer_phone, complete_voucher_sale
        
        test_phone = "0551122334"
        self.assertFalse(is_returning_customer_phone(test_phone))

        # Create order and fulfill it
        create_res = self.client.post("/api/orders/create", json={
            "category": "WASSCE",
            "quantity": 1,
            "customer_phone": test_phone,
            "payment_method": "MOMO_MTN"
        })
        ref = create_res.json()["order"]["order_reference"]
        complete_voucher_sale(ref)

        # Now phone is returning customer
        self.assertTrue(is_returning_customer_phone(test_phone))
        self.assertTrue(is_returning_customer_phone("233551122334"))

    def test_order_cancel_endpoint(self):
        """Verifies cancellation endpoint requires valid order_access_token and releases reserved vouchers."""
        create_res = self.client.post("/api/orders/create", json={
            "category": "WASSCE",
            "quantity": 1,
            "customer_phone": "0249876543",
            "payment_method": "MOMO_MTN"
        })
        self.assertEqual(create_res.status_code, 200)
        create_body = create_res.json()
        ref = create_body["order"]["order_reference"]
        access_token = create_body["order_access_token"]
        self.assertEqual(len(access_token), 64)

        # Unauthenticated cancellation without token must be rejected with 403
        unauth_cancel = self.client.post("/api/orders/cancel", json={"order_reference": ref})
        self.assertEqual(unauth_cancel.status_code, 403)

        # Authorized cancellation with order_access_token succeeds
        cancel_res = self.client.post("/api/orders/cancel", json={
            "order_reference": ref,
            "order_access_token": access_token
        })
        self.assertEqual(cancel_res.status_code, 200)
        data = cancel_res.json()
        self.assertTrue(data["success"])
        self.assertIn("released", data["message"].lower())

        # Status check reflects cancellation
        status_res = self.client.get(f"/api/orders/{ref}/status")
        self.assertEqual(status_res.status_code, 200)
        self.assertEqual(status_res.json()["payment_status"], "CANCELLED")

    def test_order_status_lifecycle_endpoint(self):
        """Verifies status endpoint handles PENDING, verification, masked unauthenticated PAID, and token-authenticated reveal."""
        create_res = self.client.post("/api/orders/create", json={
            "category": "WASSCE",
            "quantity": 1,
            "customer_phone": "0245551234",
            "payment_method": "MOMO_MTN"
        })
        create_body = create_res.json()
        ref = create_body["order"]["order_reference"]
        access_token = create_body["order_access_token"]

        # 1. PENDING status check
        status_res = self.client.get(f"/api/orders/{ref}/status")
        self.assertEqual(status_res.status_code, 200)
        self.assertEqual(status_res.json()["payment_status"], "PENDING")

        # 2. Verify payment (simulation)
        verify_res = self.client.post("/api/orders/verify", json={
            "order_reference": ref,
            "provider": "MOMO_SIMULATOR"
        })
        self.assertEqual(verify_res.status_code, 200)
        self.assertTrue(verify_res.json()["success"])
        real_pin = verify_res.json()["fulfillment"]["cards"][0]["pin"]

        # 3a. Unauthenticated status check masks PIN
        status_paid_unauth = self.client.get(f"/api/orders/{ref}/status")
        self.assertEqual(status_paid_unauth.status_code, 200)
        data_unauth = status_paid_unauth.json()
        self.assertEqual(data_unauth["payment_status"], "PAID")
        self.assertTrue(data_unauth["pin_masked"])
        self.assertTrue(data_unauth["fulfillment"]["cards"][0]["pin"].startswith("••••••••"))

        # 3b. Token-authenticated status check reveals full PIN
        status_paid_auth = self.client.get(
            f"/api/orders/{ref}/status",
            headers={"X-Order-Token": access_token}
        )
        self.assertEqual(status_paid_auth.status_code, 200)
        data_auth = status_paid_auth.json()
        self.assertFalse(data_auth["pin_masked"])
        self.assertEqual(data_auth["fulfillment"]["cards"][0]["pin"], real_pin)

    def test_admissions_live_limit_clamped(self):
        """Verifies GET /api/admissions/live clamps oversized limit values cleanly."""
        res = self.client.get("/api/admissions/live?limit=999999")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertTrue(body["success"])
        self.assertLessEqual(body["count"], 200)

    def test_admin_bulk_import_rejects_malformed_rows_and_logs_price_changes_and_csrf(self):
        """
        Verifies .agent/rules/admin-portal.md compliance:
        1. Malformed CSV/PIN rows are explicitly rejected with 400 and line numbers (never silently skipped).
        2. Price updates record an admin action audit block.
        3. Cookie-authenticated cross-origin POSTs to /api/admin/* are blocked with 403.
        """
        from checker_platform.main import create_admin_session_token
        from checker_platform.database import get_db_connection

        # 1. Malformed row in bulk import must fail with 400
        bad_bulk = self.client.post(
            "/api/admin/inventory/bulk",
            auth=("admin", "ghana2026"),
            json={
                "category": "WASSCE",
                "raw_data": "WSC_GOOD_01, 123456789012\nMALFORMED_LINE_NO_PIN\nWSC_GOOD_02, 987654321098"
            }
        )
        self.assertEqual(bad_bulk.status_code, 400)
        bad_body = bad_bulk.json()
        self.assertFalse(bad_body["success"])
        self.assertEqual(len(bad_body["malformed_rows"]), 1)
        self.assertEqual(bad_body["malformed_rows"][0]["line"], 2)

        # 2. Clean bulk import succeeds and records ADMIN_BULK_IMPORT
        ok_bulk = self.client.post(
            "/api/admin/inventory/bulk",
            auth=("admin", "ghana2026"),
            json={
                "category": "WASSCE",
                "raw_data": "WSC_VALID_BULK_01, 123456789012\nWSC_VALID_BULK_02, 987654321098"
            }
        )
        self.assertEqual(ok_bulk.status_code, 200)
        self.assertEqual(ok_bulk.json()["inserted"], 2)

        # 3. Price update appends ADMIN_SETTINGS_UPDATED block
        price_res = self.client.post(
            "/api/admin/settings",
            auth=("admin", "ghana2026"),
            json={"price_WASSCE": "21.50"}
        )
        self.assertEqual(price_res.status_code, 200)
        conn = get_db_connection()
        try:
            actions = [r["action_type"] for r in conn.execute("SELECT action_type FROM compliance_audit_ledger").fetchall()]
        finally:
            conn.close()
        self.assertIn("ADMIN_BULK_IMPORT", actions)
        self.assertIn("ADMIN_SETTINGS_UPDATED", actions)

        # 4. Cross-origin cookie POST to /api/admin/settings blocked with 403
        tok = create_admin_session_token("admin")
        csrf_client = TestClient(app)
        csrf_client.cookies.set("admin_session", tok)
        csrf_res = csrf_client.post(
            "/api/admin/settings",
            headers={"Origin": "https://evil-attacker.example"},
            json={"price_WASSCE": "1.00"}
        )
        self.assertEqual(csrf_res.status_code, 403)

if __name__ == "__main__":
    unittest.main()
