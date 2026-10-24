"""Robust descriptive signals, with evidence and data sufficiency labels."""
from collections import defaultdict
from statistics import median


def rub(value):
    # Russian grouping: spaces between thousands, no decimals ("394 400 ₽").
    return f"{value:,.0f}".replace(",", " ") + " ₽"


def detect(data):
    rows, months = data["rows"], data["months"]
    signals = []

    def add(kind, explanation, period, evidence, reliability, **values):
        signals.append({"id": f"signal-{len(signals) + 1}", "kind": kind, "explanation": explanation,
                        "period": period, "reliability": reliability,
                        "reliability_note": "Описательная статистика; это не вероятность проблемы и не признак мошенничества.",
                        "evidence": evidence, "values": values})

    if len(months) >= 4:
        latest = months[-1]
        history = months[max(0, len(months) - 7):-1]
        for field, kind, sign, text in (("income", "income_drop", -1, "Поступления снизились"),
                                         ("expense", "expense_growth", 1, "Расходы выросли")):
            reference = median(m[field] for m in history)
            mad = median(abs(m[field] - reference) for m in history)
            change = (latest[field] - reference) * sign
            threshold = max(3 * 1.4826 * mad, reference * 0.25, 1)
            if change > threshold:
                evidence_rows = [r for r in rows if r["direction"] == field and r["date"].isoformat()[:7] == latest["month"]]
                add(kind, f"{text}: {rub(latest[field])} против медианы {rub(reference)} за предыдущие {len(history)} мес.",
                    latest["month"], {"transaction_ids": [r["id"] for r in evidence_rows[:30]],
                                      "transaction_count": len(evidence_rows),
                                      "reference_months": [m["month"] for m in history]},
                    "medium" if len(history) < 6 else "high", observed=latest[field], reference=reference,
                    mad=mad, threshold=threshold,
                    change_pct=round((latest[field] / reference - 1) * 100, 2) if reference else None)
    selected = {m["month"] for m in months[-3:]}
    recent = [r for r in rows if r["date"].isoformat()[:7] in selected] if selected else rows
    incoming = [r for r in recent if r["direction"] == "income"]
    total = sum(r["amount"] for r in incoming)
    clients = defaultdict(float)
    for row in incoming:
        if row["counterparty"]:
            clients[row["counterparty"]] += row["amount"]
    if total and clients:
        client = max(clients, key=clients.get)
        share = clients[client] / total
        coverage = sum(clients.values()) / total
        if share >= 0.4:
            ids = [r["id"] for r in incoming if r["counterparty"] == client]
            add("client_concentration", f"Источник «{client}» даёт {share:.0%} всех поступлений. Проверьте сценарий задержки его оплаты.",
                {"from": min(r["date"] for r in incoming).isoformat(), "to": max(r["date"] for r in incoming).isoformat()},
                {"transaction_ids": ids[:30], "transaction_count": len(ids)},
                "medium" if len(selected) >= 3 and coverage >= 0.8 else "low", counterparty=client,
                share=round(share, 4), identified_income_share=round(coverage, 4), income_total=total)
    # Keep known counterparties separate: a recurring large client is not a retail outlier.
    buckets = defaultdict(list)
    unusual = []
    date_groups = defaultdict(list)
    for row in rows:
        date_groups[row["date"]].append(row)
    for when, group in sorted(date_groups.items()):
        for row in group:
            prior = buckets[(row["direction"], row["category"], row["counterparty"])][-100:]
            if len(prior) < 5:
                continue
            reference = median(r["amount"] for r in prior)
            mad = median(abs(r["amount"] - reference) for r in prior)
            scale = max(1.4826 * mad, reference * 0.1, 1)
            score = (row["amount"] - reference) / scale
            if score > 3.5 and row["amount"] > reference * 1.5:
                unusual.append((score, row, reference, mad, prior))
        for row in group:
            buckets[(row["direction"], row["category"], row["counterparty"])].append(row)
    for score, row, reference, mad, prior in sorted(unusual, key=lambda x: x[0], reverse=True)[:5]:
        label = "Необычно крупный расход" if row["direction"] == "expense" else "Необычно крупное поступление"
        add("large_transaction", f"{label}: {rub(row['amount'])} при обычном уровне {rub(reference)}. Уточните назначение операции.",
            row["date"].isoformat(), {"transaction_ids": [row["id"]], "reference_ids": [r["id"] for r in prior[-30:]],
                                      "reference_count": len(prior)}, "medium" if len(prior) >= 12 else "low",
            observed=row["amount"], reference=reference, mad=mad, robust_deviation=round(score, 2),
            category=row["category"], counterparty=row["counterparty"], direction=row["direction"])
    return signals


def recommend(signals, scenario):
    recommendations = []
    if scenario and scenario["cash_gap"] > 0:
        recommendations.append({"source": "scenario.cash_gap", "value": scenario["cash_gap"],
                                "text": f"Первый отрицательный остаток {scenario['first_gap_date']}; требуется запас не менее {rub(scenario['cash_gap'])} при этих допущениях. Проверьте сроки оплат и платежей."})
    if scenario and scenario["min_payment_reserve"] is not None and scenario["min_payment_reserve"] < 0:
        recommendations.append({"source": "scenario.min_payment_reserve", "value": scenario["min_payment_reserve"],
                                "text": f"Операционного потока не хватает на платежи на {rub(abs(scenario['min_payment_reserve']))} в худшем месяце. Проверьте меньшую сумму или больший срок кредита."})
    mapping = {"income_drop": "Сверьте снижение поступлений с договорами и сроками оплат; подготовьте пояснение по указанному месяцу.",
               "expense_growth": "Проверьте операции указанного месяца, которые увеличили расходы относительно предыдущих месяцев.",
               "client_concentration": "Проверьте краш-тест с задержкой платежа указанного клиента и согласуйте график оплат.",
               "large_transaction": "Проверьте назначение указанной крупной операции; не считайте её мошенничеством по одному сигналу."}
    for signal in signals:
        if len(recommendations) >= 6:
            break
        recommendations.append({"source": signal["id"], "text": mapping[signal["kind"]]})
    return recommendations
