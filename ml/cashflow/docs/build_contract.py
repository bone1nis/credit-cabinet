"""Regenerate the checked-in OpenAPI contract, using only the standard library."""
import json
from pathlib import Path


def obj(properties, required=(), **kwargs):
    return {"type": "object", "properties": properties, "required": list(required), **kwargs}


def num(low=0, high=1e12, **kwargs):
    return {"type": "number", "minimum": low, "maximum": high, **kwargs}


def integer(low, high, **kwargs):
    return {"type": "integer", "minimum": low, "maximum": high, **kwargs}


def ref(name):
    return {"$ref": f"#/components/schemas/{name}"}


def array(schema):
    return {"type": "array", "items": schema}


def text(**kwargs):
    return {"type": "string", **kwargs}


money = {"type": "number", "description": "RUB; денежные итоги округлены до копеек"}
nullable_money = {**money, "nullable": True}
date = text(format="date", description="YYYY-MM-DD, год 1900–2100")
loan = obj({"amount": num(0, 1e9, default=0), "term_months": integer(1, 360, default=24),
            "annual_rate_pct": num(0, 100, default=0)})
factors = obj({
    "revenue_drop_pct": num(0, 100, default=0),
    "rent_growth_pct": num(0, 300, default=0), "purchases_growth_pct": num(0, 300, default=0),
    "client_delay_days": integer(0, 180, default=0),
    "delayed_counterparty": text(maxLength=200, minLength=1, nullable=True,
                                description="Если не задан — крупнейший известный источник в прогнозе. Задержка только в первом прогнозном календарном месяце."),
    "loan_amount": num(0, 1e9), "loan_term_months": integer(1, 360), "loan_annual_rate_pct": num(0, 100),
})
transaction = obj({"id": text(minLength=1, maxLength=100, description="Уникальный ID. Если пропущен — row-N."),
                   "date": date, "direction": text(enum=["income", "expense"]), "amount": num(0.01),
                   "category": text(minLength=1, maxLength=200, nullable=True,
                                    description="Для стресс-факторов зарезервированы rent и purchases; остальные категории произвольные."),
                   "counterparty": text(minLength=1, maxLength=200, nullable=True,
                                        description="Идентификатор источника; одинаковый клиент должен иметь одинаковое значение.")},
                  ("date", "direction", "amount"))
request = obj({"transactions": {**array(ref("Transaction")), "maxItems": 20000, "default": []},
               "opening_balance": num(-1e12, description="Остаток на конец history_end или as_of_date; не вычисляется из выписки."),
               "history_start": date, "history_end": date, "as_of_date": date,
               "existing_monthly_payment": num(default=0, description="Сумма текущих платежей; не включать в expense выписки."),
               "horizon_months": integer(1, 24, default=6, description="Полные прогнозные месяцы; при неполной истории добавляется остаток текущего месяца."),
               "loan": ref("Loan"), "scenario": ref("Scenario"),
               "monthly_aggregates": obj({"income": num(), "expense": num(), "rent": num(default=0),
                                          "purchases": num(default=0)}, ("income", "expense")),
               "data_origin": text(description="synthetic маркирует демо. Прочие/отсутствующие значения — user_provided_unverified."),
               "data_label": text()}, ("opening_balance",),
              description="История только в RUB, без внутренних переводов, выдач и погашений кредитов. Границы истории передаются парой, не более 10 лет. Полнота выписки подтверждается вызывающим приложением. monthly_aggregates используются только при недостатке истории.")
monthly_properties = {"month": text(), "income": money, "expense": money, "existing_payment": money,
                      "loan_payment": money, "min_balance": money, "closing_balance": money,
                      "operating_headroom": money, "payment_reserve": money, "is_partial": {"type": "boolean"}}
projection_properties = {"monthly": array(ref("MonthlyProjection")),
                         "daily": array(obj({"date": date, "balance": money}, ("date", "balance"))),
                         "loan_payment": money, "minimum_balance": money, "closing_balance": money,
                         "cash_gap": money, "gap_days": integer(0, 1000),
                         "first_gap_date": {**date, "nullable": True},
                         "min_operating_headroom": nullable_money, "min_payment_reserve": nullable_money,
                         "delayed_counterparty": text(nullable=True), "delayed_amount": money,
                         "receipts_after_horizon": money}
signal_properties = {"id": text(), "kind": text(enum=["income_drop", "expense_growth", "client_concentration", "large_transaction"]),
                     "explanation": text(), "period": {"oneOf": [text(), obj({"from": date, "to": date}, ("from", "to"))]},
                     "reliability": text(enum=["low", "medium", "high"]), "reliability_note": text(),
                     "evidence": obj({"transaction_ids": array(text()), "transaction_count": integer(0, 20000),
                                      "reference_ids": array(text()), "reference_count": integer(0, 20000),
                                      "reference_months": array(text())}, ("transaction_ids",)),
                     "values": {"type": "object", "additionalProperties": True}}
evaluation = obj({"metric": text(), "folds": integer(0, 120), "baseline_mae": nullable_money,
                  "candidate_mae": nullable_money, "evaluation": text()},
                 ("folds", "baseline_mae", "candidate_mae", "evaluation"))
response_properties = {
    "schema_version": text(), "model_version": text(), "status": text(enum=["ok", "insufficient_data"]),
    "data_origin": text(enum=["synthetic", "user_provided_unverified"]),
    "data_quality": obj({"transactions": integer(0, 20000), "complete_months": integer(0, 121),
                         "history_start": {**date, "nullable": True}, "history_end": {**date, "nullable": True}},
                        ("transactions", "complete_months", "history_start", "history_end")),
    "warnings": array(text()), "historical_monthly": array(obj({"month": text(), "income": money, "expense": money}, ("month", "income", "expense"))),
    "model": obj({"mode": text(enum=["unavailable", "aggregate_estimate", "history_forecast"]),
                  "method": text(nullable=True, enum=["aggregate_estimate", "last_month", "median_3", None]),
                  "evaluation": evaluation, "monthly_levels": obj({"income": money, "expense": money}, ("income", "expense"))}, ("mode", "method")),
    "baseline": {**obj(projection_properties, tuple(projection_properties)), "nullable": True, "description": "null при status=insufficient_data"},
    "scenario": {**obj(projection_properties, tuple(projection_properties)), "nullable": True, "description": "null при status=insufficient_data"},
    "delta": {"type": "object", "nullable": True, "additionalProperties": money, "description": "Сценарий минус база; положительный cash_gap означает ухудшение."},
    "signals": array(ref("Signal")), "recommendations": array(obj({"source": text(), "text": text(), "value": money}, ("source", "text"))),
    "assumptions": array(text()), "limitations": array(text()), "applied_scenario": ref("Scenario"),
    "loans": obj({"baseline": ref("Loan"), "scenario": ref("Loan")}, ("baseline", "scenario"))}
error = obj({"error": obj({"code": text(), "message": text()}, ("code", "message"))}, ("error",))


def content(schema):
    return {"application/json": {"schema": schema}}


spec = {
    "openapi": "3.0.3", "info": {"title": "Cashflow ML API", "version": "1.0.0",
                                 "description": "Статистический краш-тест, не банковский скоринг. Stateless, без платных API. Нет авторизации: только локальная/внутренняя интеграция."},
    "servers": [{"url": "http://127.0.0.1:8000"}],
    "paths": {
        "/health": {"get": {"operationId": "health", "responses": {"200": {"description": "Ready", "content": content(obj({"status": text(), "model_version": text()}, ("status", "model_version")))}}}},
        "/api/v1/demo": {"get": {"operationId": "demo", "responses": {"200": {"description": "Синтетический запрос seed=42", "content": content(ref("AnalyzeRequest"))}}}},
        "/api/v1/analyze": {"post": {"operationId": "analyze", "requestBody": {"required": True, "content": content(ref("AnalyzeRequest"))},
                                     "responses": {"200": {"description": "Результат, включая insufficient_data без выдуманного прогноза", "content": content(ref("AnalyzeResponse"))},
                                                   **{str(code): {"description": desc, "content": content(ref("Error"))} for code, desc in
                                                      ((400, "Некорректный HTTP-запрос"), (408, "Таймаут"), (413, "Пустое тело или больше 8 MiB"),
                                                       (415, "Ожидается application/json"), (422, "Невалидный JSON или данные"), (500, "Ошибка расчёта"))}}}},
    },
    "components": {"schemas": {"AnalyzeRequest": request, "AnalyzeResponse": obj(response_properties,
        ("schema_version", "model_version", "status", "data_origin", "data_quality", "warnings", "historical_monthly", "model", "baseline", "scenario", "delta", "signals", "recommendations", "limitations")),
        "Transaction": transaction, "Loan": loan, "Scenario": factors,
        "Projection": obj(projection_properties, tuple(projection_properties)),
        "MonthlyProjection": obj(monthly_properties, tuple(monthly_properties)),
        "Signal": obj(signal_properties, tuple(signal_properties)), "Error": error}}
}

if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    (root / "openapi.json").write_text(json.dumps(spec, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
