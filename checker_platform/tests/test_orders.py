"""
Unit tests for CheckerPay Ghana - Database, Phone Validation & Order Flow
"""

import unittest
import os
import tempfile
import sqlite3

# Set test DB path before importing modules
temp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
temp_db_path = temp_db.name
temp_db.close()
os.environ["CHECKER_DB_PATH"] = temp_db_path

from checker_platform.database import (
    init_db,
    get_product_catalog,
    reserve_vouchers,
    complete_voucher_sale,
    create_order,
    get_order_details,
    lookup_orders_by_customer,
    bulk_insert_vouchers,
    release_expired_reservations,
    cancel_order
)
from checker_platform.services.payment import (
    validate_ghana_phone,
    detect_ghana_telco,
    GhanaMoMoSimulator
)
from checker_platform.services.dispatch import DispatchManager, format_ghana_phone

class TestOrderLifecycle(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        init_db()

    def test_ghana_phone_validation(self):
        self.assertTrue(validate_ghana_phone("0241234567"))
        self.assertTrue(validate_ghana_phone("0509998888"))
        self.assertTrue(validate_ghana_phone("+233241234567"))
        self.assertTrue(validate_ghana_phone("233271234567"))
        self.assertFalse(validate_ghana_phone("12345"))
        self.assertFalse(validate_ghana_phone("0123456789123"))

    def test_telco_detection(self):
        self.assertEqual(detect_ghana_telco("0241112222"), "MTN")
        self.assertEqual(detect_ghana_telco("0549998888"), "MTN")
        self.assertEqual(detect_ghana_telco("0201234567"), "TELECEL")
        self.assertEqual(detect_ghana_telco("0500001111"), "TELECEL")
        self.assertEqual(detect_ghana_telco("0275556666"), "AT")

    def test_inventory_and_purchase_cycle(self):
        # Insert test vouchers
        sample_vouchers = [
            {"serial_number": "TST_WSC_001", "pin": "123456789012"},
            {"serial_number": "TST_WSC_002", "pin": "987654321098"}
        ]
        res = bulk_insert_vouchers("WASSCE", sample_vouchers)
        self.assertEqual(res["inserted"], 2)

        # Create Order
        order_ref = "ORD-TEST-001"
        order = create_order(
            order_ref=order_ref,
            category="WASSCE",
            quantity=1,
            unit_price=22.00,
            customer_phone="0241234567",
            customer_email="test@waec.gh",
            payment_method="MOMO_MTN"
        )
        self.assertEqual(order["payment_status"], "PENDING")

        # Reserve
        reserved = reserve_vouchers("WASSCE", 1, order_ref)
        self.assertIsNotNone(reserved)
        self.assertEqual(len(reserved), 1)

        # Before payment, credentials should not be exposed
        details_before = get_order_details(order_ref)
        self.assertEqual(len(details_before["vouchers"]), 0)
        self.assertEqual(details_before["vouchers_reserved_count"], 1)

        # Complete Payment
        sold = complete_voucher_sale(order_ref)
        self.assertEqual(len(sold), 1)
        self.assertEqual(sold[0]["serial_number"], reserved[0]["serial_number"])

        # After payment, credentials must be returned
        details_after = get_order_details(order_ref)
        self.assertEqual(details_after["payment_status"], "PAID")
        self.assertEqual(len(details_after["vouchers"]), 1)

        # Test lookup by customer phone
        found_orders = lookup_orders_by_customer("0241234567")
        self.assertTrue(any(o["order_reference"] == order_ref for o in found_orders))

    def test_order_cancellation_and_inventory_release(self):
        # Insert test vouchers for cancellation test
        bulk_insert_vouchers("BECE", [{"serial_number": "TST_BEC_CANCEL", "pin": "112233445566"}])
        
        cancel_ref = "ORD-TEST-CANCEL-001"
        order = create_order(
            order_ref=cancel_ref,
            category="BECE",
            quantity=1,
            unit_price=22.00,
            customer_phone="0241234567",
            customer_email="cancel@waec.gh",
            payment_method="MOMO_MTN"
        )
        self.assertEqual(order["payment_status"], "PENDING")

        # Reserve
        reserved = reserve_vouchers("BECE", 1, cancel_ref)
        self.assertEqual(len(reserved), 1)

        # Cancel the pending order
        success, msg, released = cancel_order(cancel_ref)
        self.assertTrue(success)
        self.assertEqual(released, 1)

        # Verify order marked CANCELLED
        details = get_order_details(cancel_ref)
        self.assertEqual(details["payment_status"], "CANCELLED")

        # Verify voucher was released back to UNSOLD and can be reserved again
        new_ref = "ORD-TEST-RESERVE-AFTER-CANCEL"
        re_reserved = reserve_vouchers("BECE", 1, new_ref)
        self.assertIsNotNone(re_reserved)
        self.assertEqual(re_reserved[0]["serial_number"], "TST_BEC_CANCEL")

    def test_paid_order_cannot_be_cancelled(self):
        bulk_insert_vouchers("CSSPS", [{"serial_number": "TST_CSS_PAID", "pin": "998877665544"}])
        paid_ref = "ORD-TEST-PAID-001"
        create_order(
            order_ref=paid_ref,
            category="CSSPS",
            quantity=1,
            unit_price=20.00,
            customer_phone="0241234567",
            customer_email="paid@cssps.gov.gh",
            payment_method="MOMO_MTN"
        )
        reserve_vouchers("CSSPS", 1, paid_ref)
        complete_voucher_sale(paid_ref)

        # Attempt to cancel fulfilled order must fail
        success, msg, released = cancel_order(paid_ref)
        self.assertFalse(success)
        self.assertIn("already been paid", msg)
        self.assertEqual(released, 0)

    def test_momo_prompt_generation(self):
        prompt = GhanaMoMoSimulator.trigger_momo_prompt(
            order_ref="ORD-TEST-MOMO",
            phone="0241234567",
            amount_ghs=22.0,
            provider="MOMO_MTN"
        )
        self.assertTrue(prompt["success"])
        self.assertIn("*170#", prompt["manual_steps"])

    def test_sms_phone_normalization(self):
        self.assertEqual(format_ghana_phone("024 123 4567"), "233241234567")
        self.assertEqual(format_ghana_phone("+233 24 123 4567"), "233241234567")
        self.assertEqual(format_ghana_phone("233241234567"), "233241234567")

    def test_sms_dispatch_fallback(self):
        res = DispatchManager.dispatch_sms("0241234567", "Test SMS message")
        self.assertEqual(res["status"], "SENT")
        self.assertEqual(res["provider"], "SMS_GATEWAY_SIMULATOR")
        self.assertEqual(res["recipient"], "0241234567")

    def test_synchronous_verify_enforces_ghs_currency_and_pesewa_parity(self):
        """
        Real-world payment reconciliation rules (per .agent/rules/payments.md):
        1. Underpayment (e.g., 100 pesewas = GHS 1.00 paid for a GHS 22.00 WASSCE voucher) must be rejected (400).
        2. Foreign currency arbitrage (e.g., NGN instead of GHS) must be rejected (400).
        3. Exact pesewa match in GHS succeeds and fulfills order.
        """
        from unittest.mock import patch
        from fastapi.testclient import TestClient
        from checker_platform.main import app
        from checker_platform.database import update_setting

        bulk_insert_vouchers("WASSCE", [{"serial_number": "TST_WSC_PARITY_01", "pin": "556677889900"}])
        update_setting("paystack_secret_key", "sk_test_real_parity_check")
        client = TestClient(app)

        create_res = client.post("/api/orders/create", json={
            "category": "WASSCE",
            "quantity": 1,
            "customer_phone": "0241234567",
            "payment_method": "MOMO_MTN"
        })
        self.assertEqual(create_res.status_code, 200)
        order_body = create_res.json()["order"]
        ref = order_body["order_reference"]
        expected_pesewas = int(round(order_body["total_amount"] * 100))

        # 1. Underpayment attempt (only 100 pesewas instead of expected_pesewas)
        with patch("checker_platform.services.payment.PaystackProvider.verify_transaction") as mock_verify:
            mock_verify.return_value = {
                "status": True,
                "data": {"status": "success", "amount": 100, "currency": "GHS", "id": 101}
            }
            underpay_res = client.post("/api/orders/verify", json={"order_reference": ref, "provider": "PAYSTACK"})
            self.assertEqual(underpay_res.status_code, 400)
            self.assertEqual(get_order_details(ref)["payment_status"], "PENDING")

        # 2. Foreign currency mismatch (NGN instead of GHS)
        with patch("checker_platform.services.payment.PaystackProvider.verify_transaction") as mock_verify:
            mock_verify.return_value = {
                "status": True,
                "data": {"status": "success", "amount": expected_pesewas, "currency": "NGN", "id": 102}
            }
            fx_res = client.post("/api/orders/verify", json={"order_reference": ref, "provider": "PAYSTACK"})
            self.assertEqual(fx_res.status_code, 400)
            self.assertEqual(get_order_details(ref)["payment_status"], "PENDING")

        # 3. Exact GHS pesewa parity succeeds
        with patch("checker_platform.services.payment.PaystackProvider.verify_transaction") as mock_verify:
            mock_verify.return_value = {
                "status": True,
                "data": {"status": "success", "amount": expected_pesewas, "currency": "GHS", "id": 103}
            }
            ok_res = client.post("/api/orders/verify", json={"order_reference": ref, "provider": "PAYSTACK"})
            self.assertEqual(ok_res.status_code, 200)
            self.assertEqual(get_order_details(ref)["payment_status"], "PAID")
        update_setting("paystack_secret_key", "sk_test_sample_ghana_waec")

    def test_card_payment_skips_momo_ussd_charge_and_advisory_validates_phone(self):
        """
        Real-world rule:
        1. Choosing payment_method='CARD' initializes card checkout without triggering MoMo USSD charge.
        2. Advisory order creation rejects malformed non-Ghanaian phone numbers with 400.
        """
        from unittest.mock import patch
        from fastapi.testclient import TestClient
        from checker_platform.main import app

        bulk_insert_vouchers("BECE", [{"serial_number": "TST_BEC_CARD_01", "pin": "443322110099"}])
        client = TestClient(app)

        with patch("checker_platform.main.is_test_environment", return_value=False), \
             patch("checker_platform.main.get_setting", side_effect=lambda k, d="": "sk_live_mock_test" if k == "paystack_secret_key" else ("18.00" if "price" in k else d)), \
             patch("checker_platform.services.payment.PaystackProvider.charge_mobile_money") as mock_momo, \
             patch("checker_platform.services.payment.PaystackProvider.initialize_transaction") as mock_init:
            mock_init.return_value = {"status": True, "data": {"authorization_url": "https://checkout.paystack.com/test", "access_code": "acc_123"}}
            card_res = client.post("/api/orders/create", json={
                "category": "BECE",
                "quantity": 1,
                "customer_phone": "0241234567",
                "payment_method": "CARD"
            })
            self.assertEqual(card_res.status_code, 200)
            mock_momo.assert_not_called()
            mock_init.assert_called_once()

        bad_adv = client.post("/api/advisor/order", json={
            "tier": "TIER_HERO",
            "customer_phone": "123",
            "payment_method": "MTN_MOMO"
        })
        self.assertEqual(bad_adv.status_code, 400)

    def test_advisor_verify_rejects_storefront_voucher_order(self):
        """POST /api/advisor/verify must reject storefront ORD-... voucher orders with HTTP 400."""
        from fastapi.testclient import TestClient
        from checker_platform.main import app
        bulk_insert_vouchers("WASSCE", [{"serial_number": "TST_ADV_REJ_01", "pin": "998877665544"}])
        client = TestClient(app)
        create_res = client.post("/api/orders/create", json={
            "category": "WASSCE",
            "quantity": 1,
            "customer_phone": "0241234567",
            "payment_method": "MOMO_MTN",
        })
        self.assertEqual(create_res.status_code, 200)
        ord_ref = create_res.json()["order"]["order_reference"]

        adv_verify = client.post("/api/advisor/verify", json={
            "order_reference": ord_ref,
            "provider": "MOMO_SIMULATOR",
        })
        self.assertEqual(adv_verify.status_code, 400)
        self.assertEqual(get_order_details(ord_ref)["payment_status"], "PENDING")

    def test_status_check_pop_fallback_and_sms_dispatch(self):
        """When primary verify returns abandoned, status check falls back to -POP and dispatches SMS."""
        from unittest.mock import patch
        from fastapi.testclient import TestClient
        from checker_platform.main import app
        bulk_insert_vouchers("CSSPS", [{"serial_number": "TST_POP_01", "pin": "556677889900"}])
        client = TestClient(app)
        create_res = client.post("/api/orders/create", json={
            "category": "CSSPS",
            "quantity": 1,
            "customer_phone": "0251234567",
            "payment_method": "MOMO_MTN",
        })
        self.assertEqual(create_res.status_code, 200)
        order_body = create_res.json()["order"]
        ord_ref = order_body["order_reference"]
        tok = create_res.json().get("order_access_token")
        expected_pesewas = int(round(order_body["total_amount"] * 100))

        def fake_verify(ref):
            if ref.endswith("-POP"):
                return {"status": True, "data": {"status": "success", "amount": expected_pesewas, "currency": "GHS", "id": 777}}
            return {"status": True, "data": {"status": "abandoned", "amount": expected_pesewas, "currency": "GHS", "id": 776}}

        with patch("checker_platform.main.is_test_environment", return_value=False), \
             patch("checker_platform.main.get_setting", side_effect=lambda k, d="": "sk_live_mock_test" if k == "paystack_secret_key" else d), \
             patch("checker_platform.services.payment.PaystackProvider.verify_transaction", side_effect=fake_verify), \
             patch("checker_platform.main.DispatchManager.dispatch_sms") as mock_sms:
            st_res = client.post("/api/orders/check-status", json={"order_reference": ord_ref, "order_access_token": tok})
            self.assertEqual(st_res.status_code, 200)
            self.assertEqual(st_res.json()["payment_status"], "PAID")
            mock_sms.assert_called_once()

    def test_ghana_telco_prefixes_and_immutable_record_transaction(self):
        """Verifies 025 (MTN) and 056 (AT) prefixes and INSERT OR IGNORE immutability on record_transaction."""
        from checker_platform.services.payment import detect_ghana_telco, record_transaction
        from checker_platform.database import get_db_connection, create_order
        self.assertEqual(detect_ghana_telco("0251234567"), "MTN")
        self.assertEqual(detect_ghana_telco("0561234567"), "AT")

        create_order("ORD-IMMUT-1", "WASSCE", 1, 22.00, "0251234567", None, "MOMO_MTN")
        record_transaction("ORD-IMMUT-1", "PAYSTACK", "PREF-IMMUT-1", 22.00, "SUCCESS", {"attempt": 1})
        record_transaction("ORD-IMMUT-1", "PAYSTACK", "PREF-IMMUT-1", 99.00, "FAILED", {"attempt": 2})
        conn = get_db_connection()
        row = conn.execute("SELECT amount, status FROM transactions WHERE provider_reference = ?", ("PREF-IMMUT-1",)).fetchone()
        conn.close()
        self.assertIsNotNone(row)
        self.assertEqual(float(row["amount"]), 22.00)
        self.assertEqual(row["status"], "SUCCESS")

    def test_client_rate_limiter_thread_safety_and_pruning(self):
        """ClientRateLimiter must be safe under concurrent threads and prune expired keys."""
        import threading
        import time
        from checker_platform.services.security import ClientRateLimiter
        ClientRateLimiter.reset()
        allowed_count = 0
        lock = threading.Lock()

        def hit():
            nonlocal allowed_count
            ok, _ = ClientRateLimiter.check_rate_limit("burst:ip", max_requests=5, window_seconds=60)
            if ok:
                with lock:
                    allowed_count += 1

        threads = [threading.Thread(target=hit) for _ in range(25)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(allowed_count, 5)

        # Inject stale entry and trigger prune
        with ClientRateLimiter._lock:
            ClientRateLimiter._requests["stale:old"] = [time.time() - 999.0]
            ClientRateLimiter._last_prune = 0.0
        ClientRateLimiter.check_rate_limit("fresh:ip", max_requests=5, window_seconds=60)
        self.assertNotIn("stale:old", ClientRateLimiter._requests)
        ClientRateLimiter.reset()

if __name__ == "__main__":
    unittest.main()
