import copy
import json
import math
import unittest

from ml_service.data import InputError, prepare
from ml_service.demo import demo_payload
from ml_service.engine import analyze
from ml_service.forecast import choose_model, payment


def statement():
    rows = []
    for month in range(1, 4):
        for day, direction, amount, category, client in (
            (20, "income", 200, "sales", "A"), (3, "expense", 100, "rent", None)
        ):
            rows.append({"id": f"{month}-{direction}", "date": f"2026-{month:02}-{day:02}",
                         "direction": direction, "amount": amount, "category": category, "counterparty": client})
    return {"history_start": "2026-01-01", "history_end": "2026-03-31", "transactions": rows,
            "opening_balance": 0, "existing_monthly_payment": 0, "horizon_months": 1,
            "loan": {"amount": 0, "term_months": 12, "annual_rate_pct": 0}, "scenario": {}}


class EngineTests(unittest.TestCase):
    def test_intramonth_gap_even_when_monthly_net_is_positive(self):
        result = analyze(statement())["baseline"]
        self.assertEqual(result["closing_balance"], 100)
        self.assertEqual(result["minimum_balance"], -100)
        self.assertEqual(result["first_gap_date"], "2026-04-03")
        self.assertEqual(result["gap_days"], 17)

    def test_identity_and_purity(self):
        payload = demo_payload()
        payload["scenario"] = {}
        before = copy.deepcopy(payload)
        result = analyze(payload)
        self.assertEqual(result["baseline"], result["scenario"])
        self.assertTrue(all(value == 0 for value in result["delta"].values()))
        self.assertEqual(payload, before)
        json.dumps(result, allow_nan=False)
        self.assertEqual(result["data_origin"], "synthetic")

    def test_revenue_and_expense_stress_do_not_improve_balance(self):
        payload = statement()
        payload["scenario"] = {"revenue_drop_pct": 20, "rent_growth_pct": 10}
        result = analyze(payload)
        self.assertEqual(result["scenario"]["closing_balance"], 50)
        for b, s in zip(result["baseline"]["daily"], result["scenario"]["daily"]):
            self.assertLessEqual(s["balance"], b["balance"])

    def test_delay_conserves_cash_and_reports_beyond_horizon(self):
        payload = statement()
        payload["scenario"] = {"client_delay_days": 30}
        result = analyze(payload)
        self.assertEqual(result["scenario"]["receipts_after_horizon"], 200)
        self.assertEqual(result["scenario"]["closing_balance"], -100)
        payload["horizon_months"] = 2
        result = analyze(payload)
        self.assertEqual(result["scenario"]["receipts_after_horizon"], 0)
        self.assertEqual(result["scenario"]["closing_balance"], result["baseline"]["closing_balance"])

    def test_delay_crosses_year(self):
        payload = statement()
        for row in payload["transactions"]:
            row["date"] = row["date"].replace("2026-01", "2026-09").replace("2026-02", "2026-10").replace("2026-03", "2026-11")
        payload.update(history_start="2026-09-01", history_end="2026-11-30", horizon_months=2,
                       scenario={"client_delay_days": 30})
        result = analyze(payload)
        self.assertEqual(result["scenario"]["daily"][-1]["date"], "2027-01-31")
        self.assertEqual(result["scenario"]["closing_balance"], result["baseline"]["closing_balance"])

    def test_partial_month_excluded_from_training(self):
        payload = statement()
        payload["history_end"] = "2026-04-15"
        payload["transactions"].append({"id": "partial", "date": "2026-04-01", "amount": 1e8, "direction": "income"})
        result = analyze(payload)
        self.assertEqual(result["data_quality"]["complete_months"], 3)
        self.assertEqual(result["model"]["monthly_levels"]["income"], 200)
        self.assertEqual(result["baseline"]["daily"][0]["date"], "2026-04-16")
        self.assertTrue(result["baseline"]["monthly"][0]["is_partial"])

    def test_zero_month_retained(self):
        payload = statement()
        payload["transactions"] = [r for r in payload["transactions"] if not r["date"].startswith("2026-02")]
        months = prepare(payload)["months"]
        self.assertEqual(months[1], {"month": "2026-02", "income": 0.0, "expense": 0.0})

    def test_rolling_baseline_comparison(self):
        months = [{"income": value, "expense": 50} for value in (100, 100, 500, 100, 100, 100)]
        method, metrics = choose_model(months)
        self.assertEqual(method, "median_3")
        self.assertEqual(metrics["folds"], 3)
        self.assertEqual(metrics["candidate_mae"], 0)
        self.assertAlmostEqual(metrics["baseline_mae"], 66.67)
        method, metrics = choose_model([{"income": 100, "expense": 50}] * 6)
        self.assertEqual(method, "last_month")

    def test_annuity_known_value_and_near_zero(self):
        self.assertEqual(payment(1200, 0, 12), 100)
        self.assertAlmostEqual(payment(1000000, 20, 24), 50895.8, places=1)
        self.assertAlmostEqual(payment(1200, 1e-15, 12), 100)

    def test_loan_amount_term_and_maturity(self):
        payload = statement()
        payload.update(opening_balance=1000, horizon_months=3)
        payload["loan"] = {"amount": 120, "annual_rate_pct": 0, "term_months": 1}
        payload["scenario"] = {"loan_term_months": 2, "loan_amount": 200}
        result = analyze(payload)
        self.assertEqual([m["loan_payment"] for m in result["baseline"]["monthly"]], [120, 0, 0])
        self.assertEqual([m["loan_payment"] for m in result["scenario"]["monthly"]], [100, 100, 0])
        self.assertEqual(result["baseline"]["closing_balance"], 1180)
        self.assertEqual(result["scenario"]["closing_balance"], 1100)

    def test_existing_debt_not_double_counted_and_reserve_excludes_savings(self):
        payload = statement()
        payload.update(opening_balance=10000, existing_monthly_payment=50)
        payload["loan"] = {"amount": 1200, "annual_rate_pct": 0, "term_months": 12}
        result = analyze(payload)["baseline"]
        self.assertEqual(result["closing_balance"], 9950)
        self.assertEqual(result["min_operating_headroom"], 50)
        self.assertEqual(result["min_payment_reserve"], -50)

    def test_empty_and_short_data_fallback(self):
        result = analyze({"opening_balance": 0})
        self.assertEqual(result["status"], "insufficient_data")
        payload = statement()
        payload["history_end"] = "2026-01-31"
        payload["transactions"] = payload["transactions"][:2]
        result = analyze(payload)
        self.assertEqual(result["model"]["mode"], "aggregate_estimate")
        self.assertIsNone(result["model"]["evaluation"]["baseline_mae"])
        payload = {"opening_balance": 100, "as_of_date": "2026-01-31",
                   "monthly_aggregates": {"income": 200, "expense": 100, "rent": 40},
                   "horizon_months": 1, "scenario": {"rent_growth_pct": 50, "client_delay_days": 30}}
        result = analyze(payload)
        self.assertEqual(result["model"]["mode"], "aggregate_estimate")
        self.assertEqual(result["scenario"]["closing_balance"], 180)
        self.assertTrue(any("counterparty" in w for w in result["warnings"]))

    def test_invalid_inputs(self):
        cases = [None, [], {"opening_balance": math.nan}, {"opening_balance": True},
                 {"opening_balance": 0, "loan": {"term_months": 1.2}},
                 {"opening_balance": 0, "scenario": {"revenue_drop_pct": 101}},
                 {"opening_balance": 0, "transactions": [{}]},
                 {"opening_balance": 0, "transactions": "bad"},
                 {"opening_balance": 0, "history_start": "2026-01-01"},
                 {"opening_balance": 0, "history_start": "2026-02-30", "history_end": "2026-03-31"},
                 {"opening_balance": 0, "scenario": {"client_delay_days": -1}},
                 {"opening_balance": 0, "scenario": {"delayed_counterparty": []}}]
        for payload in cases:
            with self.subTest(payload=payload), self.assertRaises(InputError):
                analyze(payload)
        payload = statement()
        payload["transactions"].append(payload["transactions"][0].copy())
        with self.assertRaises(InputError):
            analyze(payload)
        payload = statement()
        payload["scenario"] = {"delayed_counterparty": "missing", "client_delay_days": 1}
        with self.assertRaises(InputError):
            analyze(payload)

    def test_signals_and_recommendations_have_evidence(self):
        result = analyze(demo_payload())
        self.assertTrue({"income_drop", "expense_growth", "client_concentration", "large_transaction"}.issubset({s["kind"] for s in result["signals"]}))
        ids = {r["id"] for r in demo_payload()["transactions"]}
        for signal in result["signals"]:
            self.assertTrue(set(signal["evidence"]["transaction_ids"]).issubset(ids))
            self.assertIn(signal["reliability"], ("low", "medium", "high"))
        allowed_sources = {s["id"] for s in result["signals"]} | {"scenario.cash_gap", "scenario.min_payment_reserve"}
        self.assertTrue(all(r["source"] in allowed_sources for r in result["recommendations"]))

    def test_unknown_clients_do_not_create_concentration(self):
        payload = statement()
        for row in payload["transactions"]:
            row.pop("counterparty")
        payload["scenario"] = {"client_delay_days": 30}
        result = analyze(payload)
        self.assertNotIn("client_concentration", [s["kind"] for s in result["signals"]])
        self.assertEqual(result["scenario"]["delayed_amount"], 0)

    def test_missing_rent_category_explicitly_reported(self):
        payload = statement()
        for row in payload["transactions"]:
            row.pop("category")
        payload["scenario"] = {"rent_growth_pct": 10}
        result = analyze(payload)
        self.assertEqual(result["scenario"]["closing_balance"], result["baseline"]["closing_balance"])
        self.assertTrue(any("rent_growth_pct" in w for w in result["warnings"]))

    def test_seeded_data_reproducible(self):
        self.assertEqual(demo_payload(), demo_payload())

    def test_recurring_large_client_is_not_a_retail_outlier(self):
        result = analyze(demo_payload())
        unusual = [s for s in result["signals"] if s["kind"] == "large_transaction"]
        self.assertTrue(any(s["values"]["observed"] == 270000 for s in unusual))
        self.assertTrue(all(s["values"]["direction"] == "expense" for s in unusual))

    def test_negative_opening_has_a_gap_date(self):
        payload = statement()
        payload["opening_balance"] = -10
        result = analyze(payload)["baseline"]
        self.assertEqual(result["first_gap_date"], "2026-03-31")


if __name__ == "__main__":
    unittest.main()
