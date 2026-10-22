"""Deterministic synthetic statement, with deliberately visible stress signals."""
import json
from datetime import date
from pathlib import Path
from random import Random


def demo_payload():
    rng = Random(42)
    rows = []

    def add(month, day, direction, amount, category, counterparty):
        rows.append({"id": f"demo-{len(rows) + 1:03}", "date": date(2026, month, day).isoformat(),
                     "direction": direction, "amount": round(amount, 2), "category": category,
                     "counterparty": counterparty})

    for month in range(1, 10):
        factor = 0.58 if month == 9 else 1 + rng.uniform(-0.05, 0.05)
        add(month, 20, "income", 420000 * factor, "sales", "Демо-Клиент А")
        for day in (7, 14, 21, 28):
            add(month, day, "income", 65000 * factor, "sales", "Демо-Розница")
        add(month, 3, "expense", 100000, "rent", "Демо-Арендодатель")
        for day in (5, 15, 25):
            add(month, day, "expense", 85000 + rng.uniform(-3000, 3000), "purchases", "Демо-Поставщик")
        add(month, 27, "expense", 130000, "payroll", "Демо-ФОТ")
        add(month, 28, "expense", 30000, "other", None)
        if month == 9:
            add(month, 18, "expense", 270000, "purchases", "Демо-Поставщик")
    return {"data_origin": "synthetic", "data_label": "СИНТЕТИЧЕСКИЕ ДЕМО-ДАННЫЕ; seed=42; не реальные клиенты банка",
            "history_start": "2026-01-01", "history_end": "2026-09-30", "transactions": rows,
            "opening_balance": 350000, "existing_monthly_payment": 25000, "horizon_months": 6,
            "loan": {"amount": 1000000, "term_months": 24, "annual_rate_pct": 20},
            "scenario": {"revenue_drop_pct": 20, "client_delay_days": 30, "rent_growth_pct": 15,
                         "purchases_growth_pct": 10}}


if __name__ == "__main__":
    target = Path(__file__).resolve().parents[1] / "data" / "demo.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(demo_payload(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(target)
