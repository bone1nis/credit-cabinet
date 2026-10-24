"""Public pure function for backend integration."""
from calendar import monthrange
from .data import prepare
from .forecast import build_forecast, parse_settings, simulate
from .signals import detect, recommend


def last_month_flagged(data, signals):
    """True when the X-ray marks the last complete month as an income drop or expense growth."""
    months = data["months"]
    return bool(months) and any(s["kind"] in ("income_drop", "expense_growth") and s["period"] == months[-1]["month"]
                                for s in signals)


def analyze(payload):
    data = prepare(payload)
    opening, debt, horizon, base_loan, stress_loan, factors = parse_settings(payload)
    signals = detect(data)
    forecast = build_forecast(data, payload, horizon, last_month_flagged(data, signals))
    warnings = list(data["warnings"])
    if "existing_monthly_payment" not in payload:
        warnings.append("Текущие долговые платежи не указаны: приняты равными нулю. Расходы выписки должны исключать эти платежи.")
    result = {"schema_version": "1.0", "model_version": "cashflow-statistical-v1", "status": "ok",
              "data_origin": "synthetic" if payload.get("data_origin") == "synthetic" else "user_provided_unverified",
              "data_quality": {"transactions": len(data["rows"]), "complete_months": len(data["months"]),
                               "history_start": data["start"].isoformat() if data["start"] else None,
                               "history_end": data["end"].isoformat() if data["end"] else None},
              "warnings": warnings, "historical_monthly": data["months"], "signals": signals,
              "baseline": None, "scenario": None, "delta": None,
              "limitations": ["Это оценка денежных потоков, не банковский скоринг и не решение по кредиту.",
                              "Нет размеченных исходов погашения: качество кредитного скоринга оценить нельзя.",
                              "Сигналы описывают отклонения, а не доказывают проблему или мошенничество.",
                              "Прогноз точечный, без калиброванной вероятности кассового разрыва."]}
    if not forecast:
        result.update(status="insufficient_data", model={"mode": "unavailable", "method": None},
                      recommendations=[{"source": "data_quality", "text": "Загрузите историю операций минимум за 3 полных месяца либо укажите средние поступления и расходы за месяц, дату и остаток денег на эту дату."}])
        return result
    warnings.extend(forecast["warnings"])
    rows = data["rows"]
    if rows and data["end"].day != monthrange(data["end"].year, data["end"].month)[1]:
        warnings.append("Последний месяц истории неполный: он исключён из обучения. Прогноз включает остаток текущего месяца; новый кредит платится с конца первого полного месяца.")
    categories = {e["category"] for e in forecast["events"] if e["direction"] == "expense"}
    for category, factor, text in (("rent", "rent_growth_pct", "Рост аренды не применён: в расходах нет категории «аренда»."),
                                   ("purchases", "purchases_growth_pct", "Рост закупок не применён: в расходах нет категории «закупки».")):
        if factors[factor] and category not in categories:
            warnings.append(text)
    known_clients = any(e["counterparty"] for e in forecast["events"] if e["direction"] == "income")
    if factors["client_delay_days"] and not known_clients:
        warnings.append("Задержка оплаты клиента не применена: в данных не указаны плательщики поступлений.")
    baseline = simulate(forecast, opening, debt, base_loan, {})
    scenario = simulate(forecast, opening, debt, stress_loan, factors)
    result.update(model={"mode": forecast["mode"], "method": forecast["method"], "evaluation": forecast["metrics"],
                         "monthly_levels": forecast["levels"]},
                  assumptions=[forecast["assumptions"],
                               "Остаток задан на конец истории; операции только операционные, в RUB. Переводы между своими счетами, кредитные поступления и платежи исключены из выписки.",
                               "Существующие платежи задаются отдельно и списываются в конце каждого календарного месяца.",
                               "Кредит аннуитетный без комиссий: ставка сценарная, не предложение банка. Выдача целиком потрачена на цель и не увеличивает остаток.",
                               "Задержка однократная: поступления выбранного (или крупнейшего известного) клиента первого прогнозного календарного месяца сдвигаются на указанное число дней.",
                               "Минимальный остаток включает начальный баланс. Дневные остатки рассчитаны на конец дня; порядок операций внутри дня неизвестен.",
                               "Базовый расчёт использует условия кредита из анкеты, стрессовый — выбранные факторы и, если указаны, другие сумма, ставка и срок кредита; суммы кредитов не подбираются как одобренные."],
                  baseline=baseline, scenario=scenario,
                  loans={"baseline": base_loan, "scenario": stress_loan},
                  delta={key: round(scenario[key] - baseline[key], 2) for key in
                         ("minimum_balance", "cash_gap", "closing_balance", "loan_payment", "min_operating_headroom", "min_payment_reserve")
                         if scenario[key] is not None and baseline[key] is not None},
                  applied_scenario=factors, recommendations=recommend(signals, scenario))
    return result
