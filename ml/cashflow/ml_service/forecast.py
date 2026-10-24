"""Small-data forecasting, rolling-origin evaluation and daily cash simulation."""
from calendar import monthrange
from collections import defaultdict
from datetime import timedelta
from math import expm1, log1p
from statistics import median

from .data import InputError, integer, month_add, month_end, number, parse_date


def estimate(months, method):
    sample = months[-1:] if method == "last_month" else months[-3:]
    return {key: median(m[key] for m in sample) for key in ("income", "expense")}


def choose_model(months):
    metrics = {"metric": "MAE_RUB_monthly_income_and_expense", "folds": 0,
               "baseline_mae": None, "candidate_mae": None,
               "evaluation": "Недостаточно истории: нужно 6 полных месяцев для 3 проверок."}
    if len(months) < 6:
        return "last_month", metrics
    errors = {"last_month": [], "median_3": []}
    # Every prediction sees only months BEFORE the held-out month.
    for i in range(3, len(months)):
        for method in errors:
            prediction = estimate(months[:i], method)
            errors[method].extend(abs(prediction[k] - months[i][k]) for k in prediction)
    scores = {key: sum(values) / len(values) for key, values in errors.items()}
    metrics.update(folds=len(months) - 3, baseline_mae=round(scores["last_month"], 2),
                   candidate_mae=round(scores["median_3"], 2),
                   evaluation="Последовательная проверка на следующих месяцах; при равенстве выбран baseline.")
    return ("median_3" if scores["median_3"] < scores["last_month"] else "last_month"), metrics


def payment(amount, annual_rate_pct, term_months):
    rate = annual_rate_pct / 1200
    if rate == 0:
        return amount / term_months
    return amount * rate / -expm1(-term_months * log1p(rate))


def parse_settings(payload):
    if "opening_balance" not in payload:
        raise InputError("opening_balance: нужен остаток на конец истории")
    opening = number(payload["opening_balance"], "opening_balance", -1e12)
    debt = number(payload.get("existing_monthly_payment", 0), "existing_monthly_payment")
    horizon = integer(payload.get("horizon_months", 6), "horizon_months", 1, 24)
    loan = payload.get("loan", {})
    scenario = payload.get("scenario", {})
    if not isinstance(loan, dict) or not isinstance(scenario, dict):
        raise InputError("loan и scenario: ожидается объект")
    base_loan = {"amount": number(loan.get("amount", 0), "loan.amount", 0, 1e9),
                 "annual_rate_pct": number(loan.get("annual_rate_pct", 0), "loan.annual_rate_pct", 0, 100),
                 "term_months": integer(loan.get("term_months", 24), "loan.term_months", 1, 360)}
    stress_loan = {key: scenario.get("loan_" + key, value) for key, value in base_loan.items()}
    stress_loan = {"amount": number(stress_loan["amount"], "scenario.loan_amount", 0, 1e9),
                   "annual_rate_pct": number(stress_loan["annual_rate_pct"], "scenario.loan_annual_rate_pct", 0, 100),
                   "term_months": integer(stress_loan["term_months"], "scenario.loan_term_months", 1, 360)}
    factors = {key: number(scenario.get(key, 0), f"scenario.{key}", 0, high) for key, high in
               (("revenue_drop_pct", 100), ("rent_growth_pct", 300), ("purchases_growth_pct", 300))}
    factors["client_delay_days"] = integer(scenario.get("client_delay_days", 0), "scenario.client_delay_days", 0, 180)
    client = scenario.get("delayed_counterparty")
    if client is not None and (not isinstance(client, str) or not client.strip() or len(client) > 200):
        raise InputError("scenario.delayed_counterparty: строка до 200 символов")
    factors["delayed_counterparty"] = client
    return opening, debt, horizon, base_loan, stress_loan, factors


def build_forecast(data, payload, horizon, last_month_atypical=False):
    months, rows = data["months"], data["rows"]
    warnings = []
    if len(months) >= 3 and rows:
        method, metrics = choose_model(months)
        if last_month_atypical and method == "last_month":
            # Repeating a flagged outlier month over the whole horizon would extend the anomaly.
            method = "median_3"
            metrics["evaluation"] += " Последний месяц отмечен финансовым рентгеном как нетипичный: уровень взят по медиане трёх месяцев."
            warnings.append("Последний полный месяц нетипичен (см. финансовый рентген): прогноз построен по медиане трёх последних месяцев.")
        levels = estimate(months, method)
        # Use recent empirical dates and client/category shares; no invented categories.
        selected = {m["month"] for m in months[-3:]}
        sample = [r for r in rows if r["date"].isoformat()[:7] in selected]
        mode = "history_forecast"
        assumptions = "Объёмы постоянны по месяцам; даты и доли операций взяты из последних 3 полных месяцев. Сезонность не оценена."
    else:
        method, metrics = "aggregate_estimate", {"folds": 0, "baseline_mae": None, "candidate_mae": None,
                                                    "evaluation": "Прогнозная метрика недоступна для агрегатной оценки."}
        aggregates = payload.get("monthly_aggregates")
        sample = []
        if aggregates is not None:
            if not isinstance(aggregates, dict):
                raise InputError("monthly_aggregates: ожидается объект")
            levels = {key: number(aggregates.get(key), f"monthly_aggregates.{key}") for key in ("income", "expense")}
            rent = number(aggregates.get("rent", 0), "monthly_aggregates.rent")
            purchases = number(aggregates.get("purchases", 0), "monthly_aggregates.purchases")
            if rent + purchases > levels["expense"]:
                raise InputError("Аренда и закупки в сумме превышают monthly_aggregates.expense")
            # Uniform daily allocations expose that payment timing is unknown.
            for day in range(1, 29):
                for direction, amount, category in (("income", levels["income"], None),
                                                    ("expense", rent, "rent"),
                                                    ("expense", purchases, "purchases"),
                                                    ("expense", levels["expense"] - rent - purchases, None)):
                    if amount:
                        sample.append({"date": parse_date(f"2000-01-{day:02}", "date"), "amount": amount / 28,
                                       "direction": direction, "category": category, "counterparty": None})
        elif months and rows:
            levels = {key: sum(m[key] for m in months) / len(months) for key in ("income", "expense")}
            selected = {m["month"] for m in months}
            sample = [r for r in rows if r["date"].isoformat()[:7] in selected]
        else:
            return None
        mode = "aggregate_estimate"
        assumptions = "Прозрачная оценка по агрегатам, не обученный прогноз; по ручным агрегатам потоки распределены на дни 1–28."
        basis = ("годовым цифрам анкеты: даты поступлений условны" if aggregates is not None
                 else "среднему за имеющиеся полные месяцы: прогноз ориентировочный")
        warnings.append(f"Для прогноза по истории нужно минимум 3 полных месяца операций. Сейчас расчёт по {basis}, разрыв внутри месяца может быть не виден.")
    end = data["end"]
    if end is None:
        if not payload.get("as_of_date"):
            raise InputError("as_of_date: нужна дата остатка при отсутствии истории")
        end = parse_date(payload["as_of_date"], "as_of_date")
    start = end + timedelta(days=1)
    totals = {key: sum(r["amount"] for r in sample if r["direction"] == key) for key in levels}
    if any(levels[k] > 0 and totals[k] == 0 for k in levels):
        raise InputError("Не удалось восстановить даты потоков по истории")
    events = []
    cursor = start.replace(day=1)
    # Include the remaining days of the current month, plus horizon complete months if partial.
    finish = month_end(month_add(cursor, horizon - (start.day == 1)))
    while cursor <= finish:
        for row in sample:
            when = cursor.replace(day=min(row["date"].day, monthrange(cursor.year, cursor.month)[1]))
            if when >= start:
                amount = levels[row["direction"]] * row["amount"] / totals[row["direction"]]
                events.append({"date": when, "amount": amount, "direction": row["direction"],
                               "category": row["category"], "counterparty": row["counterparty"]})
        cursor = month_add(cursor, 1)
    return {"events": events, "start": start, "finish": finish, "method": method, "mode": mode,
            "metrics": metrics, "levels": levels, "warnings": warnings, "assumptions": assumptions}


def simulate(forecast, opening, debt, loan, factors):
    by_day = defaultdict(lambda: {"income": 0.0, "expense": 0.0})
    clients = defaultdict(float)
    for event in forecast["events"]:
        if event["direction"] == "income" and event["counterparty"]:
            clients[event["counterparty"]] += event["amount"]
    client = factors.get("delayed_counterparty") or (max(clients, key=clients.get) if clients else None)
    if factors.get("delayed_counterparty") and client not in clients:
        raise InputError("delayed_counterparty отсутствует среди прогнозируемых источников поступлений")
    delayed_outside = delayed_amount = 0.0
    for event in forecast["events"]:
        when, amount, kind = event["date"], event["amount"], event["direction"]
        if kind == "income":
            amount *= 1 - factors.get("revenue_drop_pct", 0) / 100
            # A one-off delay applies only to the selected client's first forecast calendar month.
            if client and event["counterparty"] == client and when.month == forecast["start"].month and when.year == forecast["start"].year:
                when += timedelta(days=factors.get("client_delay_days", 0))
                if factors.get("client_delay_days", 0):
                    delayed_amount += amount
                if when > forecast["finish"]:
                    delayed_outside += amount
        else:
            key = {"rent": "rent_growth_pct", "purchases": "purchases_growth_pct"}.get(event["category"])
            if key:
                amount *= 1 + factors.get(key, 0) / 100
        by_day[when][kind] += amount
    monthly_payment = payment(**{"amount": loan["amount"], "annual_rate_pct": loan["annual_rate_pct"], "term_months": loan["term_months"]})
    balance, day = opening, forecast["start"]
    minimum = opening
    gap_days = 0
    first_gap = (forecast["start"] - timedelta(days=1)).isoformat() if opening < 0 else None
    monthly, daily = [], []
    current = None
    payment_index = 0
    while day <= forecast["finish"]:
        key = day.isoformat()[:7]
        if current is None or current["month"] != key:
            current = {"month": key, "income": 0.0, "expense": 0.0, "existing_payment": 0.0,
                       "loan_payment": 0.0, "min_balance": balance,
                       "is_partial": day.day != 1}
            monthly.append(current)
        flow = by_day[day]
        balance += flow["income"] - flow["expense"]
        current["income"] += flow["income"]
        current["expense"] += flow["expense"]
        if day == month_end(day):
            current["existing_payment"] = debt
            # A partial first month has no new-loan payment; first full month is payment #1.
            if not current["is_partial"]:
                payment_index += 1
                current["loan_payment"] = monthly_payment if payment_index <= loan["term_months"] else 0
            balance -= debt + current["loan_payment"]
        minimum = min(minimum, balance)
        current["min_balance"] = min(current["min_balance"], balance)
        current["closing_balance"] = balance
        if balance < 0:
            gap_days += 1
            first_gap = first_gap or day.isoformat()
        daily.append({"date": day.isoformat(), "balance": round(balance, 2)})
        day += timedelta(days=1)
    for item in monthly:
        item["operating_headroom"] = item["income"] - item["expense"] - item["existing_payment"]
        item["payment_reserve"] = item["operating_headroom"] - item["loan_payment"]
        for key, value in item.items():
            if isinstance(value, float):
                item[key] = round(value, 2)
    full = [m for m in monthly if not m["is_partial"]]
    return {"monthly": monthly, "daily": daily, "loan_payment": round(monthly_payment, 2),
            "minimum_balance": round(minimum, 2), "closing_balance": round(balance, 2),
            "cash_gap": round(max(0, -minimum), 2), "gap_days": gap_days, "first_gap_date": first_gap,
            "min_operating_headroom": min((m["operating_headroom"] for m in full), default=None),
            "min_payment_reserve": min((m["payment_reserve"] for m in full), default=None),
            "delayed_counterparty": client if factors.get("client_delay_days", 0) else None,
            "delayed_amount": round(delayed_amount, 2), "receipts_after_horizon": round(delayed_outside, 2)}
