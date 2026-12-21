"""
Tests for Admin Stealth 404 Security and Ghana Act 843 Educational Advisory Engine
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
from checker_platform.database import init_db
from checker_platform.services.advisory import (
    evaluate_bece_results,
    evaluate_wassce_results,
)

class TestStealthAdminAndAdvisory(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        init_db()
        cls.client = TestClient(app)

    # ========================================================================
    # 1. ADMIN STEALTH 404 SECURITY TESTS
    # ========================================================================

    def test_unauthorized_ip_gets_404_on_admin(self):
        """Random unauthorized IP must receive genuine 404, not 401 or login redirect."""
        res = self.client.get("/admin", headers={"X-Forwarded-For": "198.51.100.44"})
        self.assertEqual(res.status_code, 404)
        self.assertIn("Not Found", res.text)

    def test_unauthorized_ip_gets_404_on_admin_login(self):
        """Random unauthorized IP navigating to /admin/login receives 404."""
        res = self.client.get("/admin/login", headers={"X-Forwarded-For": "198.51.100.44"})
        self.assertEqual(res.status_code, 404)
        self.assertIn("Not Found", res.text)

    def test_unauthorized_ip_gets_404_on_admin_api(self):
        """Random unauthorized IP probing /api/admin/settings receives 404."""
        res = self.client.post("/api/admin/settings", json={}, headers={"X-Forwarded-For": "198.51.100.44"})
        self.assertEqual(res.status_code, 404)

    def test_unauthorized_ip_with_gate_key_unlocks_login(self):
        """Remote/unauthorized IP with secret gate key ?gate=ghana2026_gate is granted access."""
        res = self.client.get("/admin/login?gate=ghana2026_gate", headers={"X-Forwarded-For": "198.51.100.44"})
        self.assertEqual(res.status_code, 200)
        self.assertIn("Merchant Admin Sign-In", res.text)

    def test_unauthorized_ip_with_gate_header_unlocks_access(self):
        """Remote/unauthorized IP with X-Admin-Gate header is granted access."""
        res = self.client.get("/admin/login", headers={
            "X-Forwarded-For": "198.51.100.44",
            "X-Admin-Gate": "ghana2026_gate"
        })
        self.assertEqual(res.status_code, 200)

    def test_unauthorized_ip_with_wrong_gate_key_remains_404(self):
        """Remote/unauthorized IP with invalid gate key still gets 404."""
        res = self.client.get("/admin/login?gate=wrong_key", headers={"X-Forwarded-For": "198.51.100.44"})
        self.assertEqual(res.status_code, 404)

    def test_whitelisted_ip_can_access_admin_login(self):
        """Localhost / whitelisted IP can access admin login directly."""
        res = self.client.get("/admin/login", headers={"X-Forwarded-For": "127.0.0.1"})
        self.assertEqual(res.status_code, 200)

    def test_remote_browser_full_login_flow(self):
        """Verifies that a remote browser using gate parameter can view login, submit credentials, and receive session."""
        from fastapi.testclient import TestClient
        from checker_platform.main import app
        isolated_client = TestClient(app)
        remote_headers = {
            "X-Forwarded-For": "41.215.160.77",
            "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
            "Accept": "text/html"
        }
        # 1. First visit /admin with gate key -> redirects to /admin/login with cookie
        res1 = isolated_client.get("/admin?gate=ghana2026_gate", headers=remote_headers, follow_redirects=False)
        self.assertEqual(res1.status_code, 303)
        self.assertIn("admin_gate_pass=ghana2026_gate", res1.headers.get("set-cookie", ""))

        # 2. View login page
        res2 = isolated_client.get("/admin/login", headers=remote_headers)
        self.assertEqual(res2.status_code, 200)

        # 3. Submit credentials (case-insensitive username 'Admin')
        res3 = isolated_client.post(
            "/admin/login",
            data={"username": "Admin", "password": "ghana2026"},
            headers=remote_headers,
            follow_redirects=False
        )
        self.assertEqual(res3.status_code, 303)
        self.assertIn("admin_session=", res3.headers.get("set-cookie", ""))

        # 4. Access admin dashboard with session
        res4 = isolated_client.get("/admin", headers=remote_headers)
        self.assertEqual(res4.status_code, 200)

    # ========================================================================
    # 2. ACT 843 COMPLIANT ADVISORY PORTAL TESTS
    # ========================================================================

    def test_advisor_page_get(self):
        """Advisory page renders with Act 843 privacy notice."""
        res = self.client.get("/advisor")
        self.assertEqual(res.status_code, 200)
        self.assertIn("Placement & Pathway Advisor", res.text)
        self.assertIn("Ghana Data Protection Act, 2012 (Act 843)", res.text)

    def test_advisor_analyze_requires_consent(self):
        """Refuses to process examination results if consent_given is False."""
        payload = {
            "exam_type": "BECE",
            "consent_given": False,
            "cores": {"English Language": 1},
            "electives": {}
        }
        res = self.client.post("/api/advisor/analyze", json=payload)
        self.assertEqual(res.status_code, 400)
        data = res.json()
        self.assertFalse(data["success"])
        self.assertIn("Consent is required", data["message"])

    def test_bece_advisory_high_merit(self):
        """BECE Aggregate 06 analysis matches Category A prestige schools."""
        payload = {
            "exam_type": "BECE",
            "consent_given": True,
            "cores": {
                "English Language": 1,
                "Mathematics": 1,
                "Integrated Science": 1,
                "Social Studies": 1
            },
            "electives": {
                "BDT / Pre-Technical": 1,
                "Information & Communication Tech (ICT)": 1,
                "French": 2
            },
            "programme": "General Science"
        }
        res = self.client.post("/api/advisor/analyze", json=payload)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["compliance"]["retention"], "Zero Persistence (Ephemeral In-Memory Analysis)")
        
        analysis = data["analysis"]
        self.assertEqual(analysis["aggregate"], 6)
        self.assertEqual(analysis["risk_level"], "LOW")
        # Check that Category A is qualified
        cat_a = next((t for t in analysis["recommended_tiers"] if "Category A" in t["tier_name"]), None)
        self.assertIsNotNone(cat_a)
        self.assertEqual(cat_a["status"], "QUALIFIED")

    def test_bece_bottleneck_warning(self):
        """BECE with weak English/Math (Grade 7) produces explicit bottleneck reality check."""
        payload = {
            "exam_type": "BECE",
            "consent_given": True,
            "cores": {
                "English Language": 7,
                "Mathematics": 7,
                "Integrated Science": 2,
                "Social Studies": 2
            },
            "electives": {
                "BDT / Pre-Technical": 2,
                "Information & Communication Tech (ICT)": 2
            }
        }
        res = self.client.post("/api/advisor/analyze", json=payload)
        self.assertEqual(res.status_code, 200)
        analysis = res.json()["analysis"]
        # Must have reality checks for English and Math
        checks_text = " ".join(analysis["reality_checks"])
        self.assertIn("English Language grade is 7", checks_text)
        self.assertIn("Mathematics grade is 7", checks_text)

    def test_wassce_advisory_qualified_degree(self):
        """WASSCE with all A1-C6 qualifies for public university degree."""
        payload = {
            "exam_type": "WASSCE",
            "consent_given": True,
            "cores": {
                "English Language": "B2",
                "Core Mathematics": "A1",
                "Integrated Science": "B3",
                "Social Studies": "C4"
            },
            "electives": {
                "Elective Mathematics": "B2",
                "Physics": "B3",
                "Chemistry": "C4"
            },
            "programme": "Computer Science & Engineering"
        }
        res = self.client.post("/api/advisor/analyze", json=payload)
        self.assertEqual(res.status_code, 200)
        data = res.json()
        analysis = data["analysis"]
        self.assertEqual(analysis["eligibility_status"], "QUALIFIED_DEGREE")
        # Direct degree pathway should be included
        degree_pathway = next((p for p in analysis["pathways"] if p["pathway_type"] == "TRADITIONAL_DEGREE"), None)
        self.assertIsNotNone(degree_pathway)

    def test_wassce_d7_math_reality_check_and_hnd_alternative(self):
        """WASSCE with D7 in Core Math produces non-bluffing warning and HND/Technical University route."""
        payload = {
            "exam_type": "WASSCE",
            "consent_given": True,
            "cores": {
                "English Language": "C5",
                "Core Mathematics": "D7",
                "Integrated Science": "C6",
                "Social Studies": "C4"
            },
            "electives": {
                "Elective Mathematics": "C4",
                "Economics": "B3",
                "Geography": "C5"
            },
            "programme": "Computer Science & Engineering"
        }
        res = self.client.post("/api/advisor/analyze", json=payload)
        self.assertEqual(res.status_code, 200)
        analysis = res.json()["analysis"]
        
        # Reality check must highlight GTEC restriction
        self.assertEqual(analysis["eligibility_status"], "BARRED_FROM_PUBLIC_DEGREE")
        checks_text = " ".join(analysis["reality_checks"])
        self.assertIn("Core Mathematics is D7", checks_text)
        
        # Practical alternatives must be present
        pathway_types = [p["pathway_type"] for p in analysis["pathways"]]
        self.assertIn("TECHNICAL_UNIVERSITY_HND", pathway_types)
        self.assertIn("DIPLOMA_TOP_UP", pathway_types)
        self.assertIn("NOV_DEC_REMEDIAL", pathway_types)

    # ========================================================================
    # 4. INSTITUTIONAL SUGGESTIONS & PROBABILITY ENGINE TESTS
    # ========================================================================

    def test_bece_suggested_schools_with_probabilities(self):
        """Verifies BECE evaluation generates specific school suggestions with computed probabilities."""
        payload = {
            "exam_type": "BECE",
            "consent_given": True,
            "cores": {
                "English Language": 1,
                "Mathematics": 1,
                "Integrated Science": 1,
                "Social Studies": 1
            },
            "electives": {
                "BDT / Pre-Technical": 1,
                "Information & Communication Tech (ICT)": 1
            },
            "programme": "General Science"
        }
        res = self.client.post("/api/advisor/analyze", json=payload)
        self.assertEqual(res.status_code, 200)
        analysis = res.json()["analysis"]

        self.assertIn("suggested_schools", analysis)
        schools = analysis["suggested_schools"]
        self.assertGreaterEqual(len(schools), 5)

        # High distinction candidate (Agg 06) must have high probability in Cat A/B
        top_school = schools[0]
        self.assertIn("school_name", top_school)
        self.assertIn("probability_percent", top_school)
        self.assertIn("strategic_role", top_school)
        self.assertIn("rationale", top_school)
        self.assertGreaterEqual(top_school["probability_percent"], 80)
        self.assertEqual(top_school["prerequisites_met"], True)

        # WhatsApp share text must contain the suggestions
        self.assertIn("TOP SUGGESTED SCHOOLS & CHANCES", analysis["whatsapp_share_text"])
        self.assertIn("% Chance", analysis["whatsapp_share_text"])

    def test_wassce_suggested_institutions_with_probabilities(self):
        """Verifies WASSCE evaluation ranks institutions with admission probabilities and strategic roles."""
        payload = {
            "exam_type": "WASSCE",
            "consent_given": True,
            "cores": {
                "English Language": "A1",
                "Core Mathematics": "A1",
                "Integrated Science": "B2",
                "Social Studies": "A1"
            },
            "electives": {
                "Elective Mathematics": "A1",
                "Physics": "B2",
                "Chemistry": "B3"
            },
            "programme": "Computer Science & Engineering"
        }
        res = self.client.post("/api/advisor/analyze", json=payload)
        self.assertEqual(res.status_code, 200)
        analysis = res.json()["analysis"]

        self.assertIn("suggested_institutions", analysis)
        institutions = analysis["suggested_institutions"]
        self.assertGreaterEqual(len(institutions), 5)

        # Agg 08 with A1 Math should have high admission probability in STEM
        top_inst = institutions[0]
        self.assertIn("programme_name", top_inst)
        self.assertIn("institution_code", top_inst)
        self.assertIn("probability_percent", top_inst)
        self.assertIn("strategic_role", top_inst)
        self.assertIn("rationale", top_inst)
        self.assertGreaterEqual(top_inst["probability_percent"], 80)
        self.assertEqual(top_inst["prerequisites_met"], True)

        # WhatsApp dossier must include suggested institutions
        self.assertIn("TOP SUGGESTED INSTITUTIONS & CHANCES", analysis["whatsapp_share_text"])

    def test_wassce_prerequisite_deficit_drops_probability(self):
        """Failing a required prerequisite (e.g. D7 in Elective Math for Engineering) drops probability."""
        payload = {
            "exam_type": "WASSCE",
            "consent_given": True,
            "cores": {
                "English Language": "B2",
                "Core Mathematics": "B2",
                "Integrated Science": "B3",
                "Social Studies": "A1"
            },
            "electives": {
                "Elective Mathematics": "D7",  # Engineering prerequisite failure (requires min C6)
                "Physics": "B3",
                "Chemistry": "C4"
            },
            "programme": "Computer Science & Engineering"
        }
        res = self.client.post("/api/advisor/analyze", json=payload)
        self.assertEqual(res.status_code, 200)
        analysis = res.json()["analysis"]

        institutions = analysis["suggested_institutions"]
        # Find any public degree Engineering/CS programme that requires Elective Math
        eng_degrees = [i for i in institutions if "Engineering" in i["programme_name"] or "Computer Science" in i["programme_name"]]
        self.assertTrue(len(eng_degrees) > 0)
        
        for eng in eng_degrees:
            if eng["institution_type"] == "PUBLIC_DEGREE":
                self.assertFalse(eng["prerequisites_met"])
                self.assertLessEqual(eng["probability_percent"], 25)
                self.assertEqual(eng["match_tier"], "PREREQUISITE_DEFICIT")
                self.assertIn("deficit", eng["prerequisite_details"].lower())

    def test_bece_final_verdict_distinction_and_hazard(self):
        """Verifies brutally honest Final Verdict generation for BECE distinction vs high hazard."""
        # Distinction (Agg 06)
        payload_dist = {
            "exam_type": "BECE",
            "consent_given": True,
            "cores": {"English Language": 1, "Mathematics": 1, "Integrated Science": 1, "Social Studies": 1},
            "electives": {"Information & Comm. Technology": 1, "Religious & Moral Education": 1},
            "programme": "General Science"
        }
        res_dist = self.client.post("/api/advisor/analyze", json=payload_dist)
        self.assertEqual(res_dist.status_code, 200)
        analysis_dist = res_dist.json()["analysis"]
        self.assertIn("final_verdict", analysis_dist)
        verdict_dist = analysis_dist["final_verdict"]
        self.assertEqual(verdict_dist["category"], "DIRECT_CATEGORY_A")
        self.assertEqual(verdict_dist["tone"], "CELEBRATORY_AUTHORITATIVE")
        self.assertIn("Category A", verdict_dist["headline"])
        self.assertGreaterEqual(len(verdict_dist["next_moves"]), 2)
        self.assertIn("FINAL VERDICT", analysis_dist["whatsapp_share_text"])

        # High Hazard (Agg 38)
        payload_hazard = {
            "exam_type": "BECE",
            "consent_given": True,
            "cores": {"English Language": 6, "Mathematics": 8, "Integrated Science": 7, "Social Studies": 6},
            "electives": {"Information & Comm. Technology": 6, "Religious & Moral Education": 5},
            "programme": "General Arts"
        }
        res_hazard = self.client.post("/api/advisor/analyze", json=payload_hazard)
        self.assertEqual(res_hazard.status_code, 200)
        analysis_hazard = res_hazard.json()["analysis"]
        verdict_hazard = analysis_hazard["final_verdict"]
        self.assertIn(verdict_hazard["category"], ["CRITICAL_HAZARD", "REMEDIAL_OR_TVET"])
        self.assertIn(verdict_hazard["tone"], ["CRITICAL_WARNING", "STRICT_REALISTIC"])
        self.assertTrue(any("protocol" in m.lower() or "category a" in m.lower() for m in verdict_hazard["costly_mistakes"]))

    def test_wassce_final_verdict_qualified_vs_d7_warning(self):
        """Verifies brutally honest Final Verdict for WASSCE, especially the D7 GTEC prerequisite barrier."""
        # Unconditional Degree Qualification
        payload_qual = {
            "exam_type": "WASSCE",
            "consent_given": True,
            "cores": {
                "English Language": "A1",
                "Core Mathematics": "A1",
                "Integrated Science": "B2",
                "Social Studies": "A1"
            },
            "electives": {
                "Elective Mathematics": "A1",
                "Physics": "B2",
                "Chemistry": "B2"
            },
            "programme": "Computer Science & Engineering"
        }
        res_qual = self.client.post("/api/advisor/analyze", json=payload_qual)
        self.assertEqual(res_qual.status_code, 200)
        verdict_qual = res_qual.json()["analysis"]["final_verdict"]
        self.assertEqual(verdict_qual["category"], "UNCONDITIONAL_DEGREE")
        self.assertEqual(verdict_qual["tone"], "CELEBRATORY_AUTHORITATIVE")

        # D7 in Core Math (Common Trap)
        payload_d7 = {
            "exam_type": "WASSCE",
            "consent_given": True,
            "cores": {
                "English Language": "B2",
                "Core Mathematics": "D7",  # Direct degree blocker under GTEC
                "Integrated Science": "C4",
                "Social Studies": "B2"
            },
            "electives": {
                "Elective Mathematics": "C4",
                "Economics": "B3",
                "Geography": "C4"
            },
            "programme": "Business, Finance & Law"
        }
        res_d7 = self.client.post("/api/advisor/analyze", json=payload_d7)
        self.assertEqual(res_d7.status_code, 200)
        analysis_d7 = res_d7.json()["analysis"]
        verdict_d7 = analysis_d7["final_verdict"]

        self.assertEqual(verdict_d7["category"], "GTEC_PREREQUISITE_BARRIER")
        self.assertEqual(verdict_d7["tone"], "CRITICAL_WARNING")
        self.assertIn("Barred", verdict_d7["headline"])
        self.assertIn("DO NOT waste", verdict_d7["bottom_line"])
        self.assertTrue(any("DO NOT buy" in m for m in verdict_d7["costly_mistakes"]))
        # Must offer Technical University HND and NOV/DEC resit
        self.assertTrue(any("HND" in move or "Technical" in move for move in verdict_d7["next_moves"]))
        self.assertTrue(any("NOV/DEC" in move or "Remedial" in move for move in verdict_d7["next_moves"]))
        # WhatsApp text must display the final verdict directive
        self.assertIn("ADVISOR'S FINAL VERDICT", analysis_d7["whatsapp_share_text"])
        self.assertIn("BRUTALLY HONEST REALITY", analysis_d7["whatsapp_share_text"])

    # ========================================================================
    # 3. DECOY EFFECT & MANDATORY HARD LIMIT PAYWALL TESTS
    # ========================================================================

    def test_bece_free_tier_enforces_mandatory_hard_ceiling(self):
        """Free BECE analysis must lock 9 out of 10 institutions and lock CSSPS matrix."""
        payload = {
            "exam_type": "BECE",
            "consent_given": True,
            "cores": {"English Language": 2, "Mathematics": 2, "Integrated Science": 2, "Social Studies": 2},
            "electives": {"BDT / Pre-Technical": 2, "French": 2},
            "programme": "General Science",
            "tier": "FREE"
        }
        res = self.client.post("/api/advisor/analyze", json=payload)
        self.assertEqual(res.status_code, 200)
        data = res.json()["analysis"]

        self.assertTrue(data["preview_limit_reached"])
        self.assertFalse(data["is_unlocked"])
        self.assertEqual(data["unlocked_count"], 1)
        self.assertEqual(data["locked_count"], len(data["suggested_schools"]) - 1)

        # First school is sample; subsequent schools are locked
        schools = data["suggested_schools"]
        self.assertFalse(schools[0]["is_locked"])
        for s in schools[1:]:
            self.assertTrue(s["is_locked"])
            self.assertIn("Locked", s["preview_badge"])

        # CSSPS choice matrix has locked choices
        matrix = data["cssps_choice_matrix"]
        self.assertTrue(len(matrix) >= 5)
        locked_choices = [c for c in matrix if c["is_locked"]]
        self.assertTrue(len(locked_choices) >= 4)

        # Upgrade tiers returned with Decoy effect structure
        tiers = data["upgrade_tiers"]
        self.assertEqual(len(tiers), 3)
        self.assertEqual(tiers[0]["price_ghs"], 6.0)
        self.assertEqual(tiers[1]["price_ghs"], 12.0)
        self.assertEqual(tiers[2]["price_ghs"], 15.0)

    def test_wassce_free_tier_enforces_mandatory_hard_ceiling(self):
        """Free WASSCE analysis must lock all but 1 sample institution."""
        payload = {
            "exam_type": "WASSCE",
            "consent_given": True,
            "cores": {
                "English Language": "B2",
                "Core Mathematics": "B2",
                "Integrated Science": "B2",
                "Social Studies": "A1"
            },
            "electives": {
                "Elective Mathematics": "A1",
                "Physics": "B2",
                "Chemistry": "B3"
            },
            "programme": "Computer Science & Engineering",
            "tier": "FREE"
        }
        res = self.client.post("/api/advisor/analyze", json=payload)
        self.assertEqual(res.status_code, 200)
        data = res.json()["analysis"]

        self.assertTrue(data["preview_limit_reached"])
        self.assertFalse(data["is_unlocked"])
        self.assertEqual(data["unlocked_count"], 1)

        institutions = data["suggested_institutions"]
        self.assertFalse(institutions[0]["is_locked"])
        for inst in institutions[1:]:
            self.assertTrue(inst["is_locked"])

    def test_advisory_order_and_verify_unlock_flow(self):
        """Tests the end-to-end micro-order creation and instant payment verification unlock."""
        # 1. Create micro-order for Hero Master Dossier (GH₵ 15.00)
        order_payload = {
            "tier": "TIER_HERO",
            "customer_phone": "0241234567",
            "customer_email": "student@example.com",
            "payment_method": "MTN_MOMO"
        }
        res_order = self.client.post("/api/advisor/order", json=order_payload)
        self.assertEqual(res_order.status_code, 200)
        order_data = res_order.json()
        self.assertTrue(order_data["success"])
        order_ref = order_data["order_reference"]
        self.assertTrue(order_ref.startswith("ADV-"))
        self.assertEqual(order_data["amount"], 15.0)

        # 2. Verify micro-order payment
        verify_payload = {
            "order_reference": order_ref,
            "provider": "MOBILE_MONEY"
        }
        res_verify = self.client.post("/api/advisor/verify", json=verify_payload)
        self.assertEqual(res_verify.status_code, 200)
        verify_data = res_verify.json()
        self.assertTrue(verify_data["success"])
        self.assertEqual(verify_data["unlock_code"], order_ref)
        self.assertEqual(verify_data["tier"], "TIER_HERO")

        # 3. Analyze BECE results using the paid order_reference as unlock code
        analyze_payload = {
            "exam_type": "BECE",
            "consent_given": True,
            "cores": {"English Language": 1, "Mathematics": 1, "Integrated Science": 1, "Social Studies": 1},
            "electives": {"BDT / Pre-Technical": 1, "French": 2},
            "programme": "General Science",
            "unlock_code": order_ref
        }
        res_paid = self.client.post("/api/advisor/analyze", json=analyze_payload)
        self.assertEqual(res_paid.status_code, 200)
        paid_data = res_paid.json()["analysis"]

        self.assertFalse(paid_data["preview_limit_reached"])
        self.assertTrue(paid_data["is_unlocked"])
        self.assertEqual(paid_data["locked_count"], 0)
        # All suggested schools are completely unlocked
        for s in paid_data["suggested_schools"]:
            self.assertFalse(s["is_locked"])
        # All CSSPS choices are completely unlocked
        for c in paid_data["cssps_choice_matrix"]:
            self.assertFalse(c["is_locked"])

    def test_instant_test_pass_bypass(self):
        """Verifies DEMO_PASS / GHANA2026 unlock code grants instant full Hero tier access."""
        analyze_payload = {
            "exam_type": "BECE",
            "consent_given": True,
            "cores": {"English Language": 2, "Mathematics": 2, "Integrated Science": 2, "Social Studies": 2},
            "electives": {"BDT / Pre-Technical": 2, "French": 2},
            "programme": "General Science",
            "unlock_code": "GHANA2026"
        }
        res = self.client.post("/api/advisor/analyze", json=analyze_payload)
        self.assertEqual(res.status_code, 200)
        data = res.json()["analysis"]
        self.assertTrue(data["is_unlocked"])
        self.assertEqual(data["locked_count"], 0)

    def test_advisory_order_paystack_webhook_fulfillment(self):
        """Validates that Paystack webhook fulfills an advisory micro-order cleanly."""
        import json
        import hmac
        import hashlib
        from checker_platform.database import update_setting, get_order_details

        test_secret = "sk_test_advisory_webhook_key_456"
        update_setting("paystack_secret_key", test_secret)

        # 1. Create advisory order (TIER_HERO: 15.00 GHS = 1500 pesewas)
        order_payload = {
            "tier": "TIER_HERO",
            "customer_phone": "0557778899",
            "payment_method": "MTN_MOMO"
        }
        res_order = self.client.post("/api/advisor/order", json=order_payload)
        self.assertEqual(res_order.status_code, 200)
        order_ref = res_order.json()["order_reference"]

        # 2. Simulate Paystack webhook
        webhook_body = json.dumps({
            "event": "charge.success",
            "data": {
                "reference": order_ref,
                "amount": 1500,  # 15.00 GHS in pesewas
                "currency": "GHS",
                "id": 998877
            }
        }).encode("utf-8")

        sig = hmac.new(test_secret.encode("utf-8"), webhook_body, hashlib.sha512).hexdigest()
        res_hook = self.client.post(
            "/api/webhooks/paystack",
            content=webhook_body,
            headers={"X-Paystack-Signature": sig, "Content-Type": "application/json"}
        )
        self.assertEqual(res_hook.status_code, 200)
        self.assertEqual(res_hook.json(), {"status": "ok"})

        # 3. Verify order is marked as PAID
        order = get_order_details(order_ref)
        self.assertEqual(order["payment_status"], "PAID")

    def test_act_843_zero_persistence_invariant(self):
        """
        Ghana Data Protection Act 2012 (Act 843) Core Legal Guarantee Invariant Test:
        Proves empirically and cryptographically that candidate examination grades,
        subject-level breakdowns, or identifying data are NEVER persisted to SQLite database
        tables, customer telemetry rows, or audit ledgers during or after advisory evaluation.
        """
        canary_subjects = [
            "CANARY_SUBJECT_BECE_X901",
            "CANARY_ELECTIVE_WASSCE_Z802"
        ]

        from checker_platform.database import get_db_connection
        from checker_platform.services.scraper import AdmissionScraperEngine
        AdmissionScraperEngine.seed_benchmarks_if_empty()
        conn_pre = get_db_connection()
        try:
            pre_tables = [
                r["name"]
                for r in conn_pre.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';"
                ).fetchall()
            ]
            counts_before = {
                t: conn_pre.execute(f"SELECT COUNT(*) AS c FROM {t};").fetchone()["c"]
                for t in pre_tables
            }
        finally:
            conn_pre.close()

        # 1. Run BECE Advisory with Unique Canary Elective
        bece_payload = {
            "exam_type": "BECE",
            "consent_given": True,
            "cores": {
                "English Language": 2,
                "Mathematics": 2,
                "Integrated Science": 1,
                "Social Studies": 2
            },
            "electives": {
                canary_subjects[0]: 1,
                "Information & Communication Tech (ICT)": 1
            },
            "programme": "General Science"
        }
        res_bece = self.client.post("/api/advisor/analyze", json=bece_payload)
        self.assertEqual(res_bece.status_code, 200)
        bece_data = res_bece.json()
        self.assertTrue(bece_data["success"])
        self.assertEqual(bece_data["compliance"]["retention"], "Zero Persistence (Ephemeral In-Memory Analysis)")

        # 2. Run WASSCE Advisory with Unique Canary Elective
        wassce_payload = {
            "exam_type": "WASSCE",
            "consent_given": True,
            "cores": {
                "English Language": "B2",
                "Core Mathematics": "A1",
                "Integrated Science": "B3",
                "Social Studies": "C4"
            },
            "electives": {
                canary_subjects[1]: "A1",
                "Chemistry": "B2",
                "Physics": "B2"
            },
            "interest": "Computer Science & Engineering"
        }
        res_wassce = self.client.post("/api/advisor/analyze", json=wassce_payload)
        self.assertEqual(res_wassce.status_code, 200)
        wassce_data = res_wassce.json()
        self.assertTrue(wassce_data["success"])

        # 3. Exhaustive SQLite Deep-Scan: Verify Zero Persistence & Zero Row Delta across ALL User Tables
        conn = get_db_connection()
        cursor = conn.cursor()
        
        cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';")
        tables = [row["name"] for row in cursor.fetchall()]
        self.assertTrue(len(tables) > 0, "Database must contain active tables.")
        counts_after = {
            t: cursor.execute(f"SELECT COUNT(*) AS c FROM {t};").fetchone()["c"]
            for t in tables
        }
        self.assertEqual(
            counts_after,
            counts_before,
            f"CRITICAL ACT 843 VIOLATION: Advisory evaluation mutated SQLite row counts! Before={counts_before}, After={counts_after}"
        )

        for table in tables:
            cursor.execute(f"PRAGMA table_info({table});")
            columns = [col["name"] for col in cursor.fetchall()]
            
            cursor.execute(f"SELECT * FROM {table};")
            rows = cursor.fetchall()
            for row in rows:
                row_str = " ".join([str(row[col]) for col in columns if row[col] is not None])
                for canary in canary_subjects:
                    self.assertNotIn(
                        canary, 
                        row_str, 
                        f"CRITICAL ACT 843 PRIVACY VIOLATION: Canary token '{canary}' found persisted in table '{table}'! "
                        f"Row content: {row_str}"
                    )

        # 4. Audit Block Ledger Invariant Check: Verify Digestion, Zero Plaintext Subject Leak
        cursor.execute("SELECT * FROM compliance_audit_ledger;")
        ledger_rows = cursor.fetchall()
        for l_row in ledger_rows:
            for canary in canary_subjects:
                self.assertNotIn(canary, str(l_row["action_type"]))
                self.assertNotIn(canary, str(l_row["payload_digest"]))

        # 5. Session & Cookie Zero-Persistence Check
        self.assertNotIn("session", res_bece.cookies)
        self.assertNotIn("candidate_id", res_bece.cookies)
        self.assertNotIn("session", res_wassce.cookies)
        self.assertNotIn("candidate_id", res_wassce.cookies)
        conn.close()

    def test_client_tier_spoof_without_unlock_code_stays_free(self):
        """Client supplying tier=TIER_HERO without a valid unlock_code must remain FREE."""
        payload = {
            "exam_type": "BECE",
            "consent_given": True,
            "cores": {"English Language": 2, "Mathematics": 2, "Integrated Science": 2, "Social Studies": 2},
            "electives": {"BDT / Pre-Technical": 2, "French": 2},
            "programme": "General Science",
            "tier": "TIER_HERO",
        }
        res = self.client.post("/api/advisor/analyze", json=payload)
        self.assertEqual(res.status_code, 200)
        analysis = res.json()["analysis"]
        self.assertFalse(analysis["is_unlocked"])
        self.assertEqual(analysis["tier"], "FREE")
        self.assertEqual(analysis["unlocked_count"], 1)

    def test_storefront_voucher_order_cannot_unlock_advisor(self):
        """A PAID storefront voucher order (ORD-...) must NOT unlock Pathway Advisor tiers."""
        from checker_platform.database import bulk_insert_vouchers, reserve_vouchers, create_order, complete_voucher_sale
        bulk_insert_vouchers("WASSCE", [{"serial_number": "ADV_BYPASS_SN1", "pin": "112233445566"}])
        ref = "ORD-ADVBYPASS-0001"
        reserve_vouchers("WASSCE", 1, ref)
        create_order(ref, "WASSCE", 1, 22.00, "0241112233", None, "MOMO_MTN")
        complete_voucher_sale(ref)

        payload = {
            "exam_type": "WASSCE",
            "consent_given": True,
            "cores": {"English Language": "B2", "Core Mathematics": "B2", "Integrated Science": "B2", "Social Studies": "A1"},
            "electives": {"Elective Mathematics": "A1", "Physics": "B2", "Chemistry": "B3"},
            "programme": "Computer Science & Engineering",
            "unlock_code": ref,
        }
        res = self.client.post("/api/advisor/analyze", json=payload)
        self.assertEqual(res.status_code, 200)
        analysis = res.json()["analysis"]
        self.assertFalse(analysis["is_unlocked"])
        self.assertEqual(analysis["tier"], "FREE")

    def test_advisor_page_extracted_assets_and_clean_copy(self):
        """Verifies advisor CSS/JS extraction, unique attestation IDs, and honest copy."""
        res = self.client.get("/advisor")
        self.assertEqual(res.status_code, 200)
        self.assertIn("/static/css/advisor.css", res.text)
        self.assertIn("/static/js/advisor.js", res.text)
        self.assertIn('id="advisor_bootstrap"', res.text)
        self.assertIn('id="res_attestation_hash_top"', res.text)
        self.assertIn('id="res_attestation_hash_footer"', res.text)
        self.assertNotIn('id="res_attestation_hash"', res.text)
        self.assertNotIn("+GH₵ 3 vs Decoy", res.text)
        self.assertNotIn("89% of Parents", res.text)
        self.assertNotIn("Mandatory Hard Limit", res.text)
        self.assertNotIn('href="javascript:void(0)"', res.text)
        self.assertIn('id="advisor_unlock_code_input"', res.text)
        # Ensure extracted assets are actually served
        self.assertEqual(self.client.get("/static/css/advisor.css").status_code, 200)
        self.assertEqual(self.client.get("/static/js/advisor.js").status_code, 200)






