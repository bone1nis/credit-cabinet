"""Run from ml/cashflow: python docs/export_examples.py."""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))
from ml_service.engine import analyze

request = {"data_origin": "synthetic", "opening_balance": 300000, "as_of_date": "2026-09-30",
           "monthly_aggregates": {"income": 700000, "expense": 500000, "rent": 100000, "purchases": 250000},
           "existing_monthly_payment": 25000, "horizon_months": 1,
           "loan": {"amount": 1000000, "annual_rate_pct": 20, "term_months": 24},
           "scenario": {"revenue_drop_pct": 20, "rent_growth_pct": 15}}
target = HERE.parents[3] / "docs" / "ml-examples"
for name, value in (("cashflow.request.json", request), ("cashflow.response.json", analyze(request))):
    (target / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
