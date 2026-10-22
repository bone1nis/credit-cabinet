"""Single source for strict request/response schemas and boundary validation."""
import math
import re
from datetime import date


class ValidationError(ValueError):
    pass


def obj(properties, required=None):
    return {"type": "object", "properties": properties,
            "required": list(properties) if required is None else required,
            "additionalProperties": False}


def string(limit=1200, **extra):
    return {"type": "string", "minLength": 1, "maxLength": limit, **extra}


def enum(*items):
    return {"type": "string", "enum": list(items)}


def array(items, limit=10):
    return {"type": "array", "items": items, "maxItems": limit}


ID = string(80, pattern=r"^[A-Za-z0-9_.:-]+$")
MONEY = {"type": "number", "minimum": -1e12, "maximum": 1e12}
POSITIVE = {**MONEY, "minimum": 0}
NULL_MONEY = {**MONEY, "type": ["number", "null"]}
DAY = {**string(10), "format": "date"}
INTENTS = ("overview", "why", "cash_gap", "payment", "signals", "compare",
           "next_steps", "data_quality", "change_terms", "unsupported")
INTENT = enum(*INTENTS)
KINDS = ("missing_data", "payment_limit", "amount_limit", "stop_factor", "product_mismatch", "review_required")
OBSTACLE = obj({"id": ID, "kind": enum(*KINDS), "explanation": string(),
                "actions": array(string(500), 5), "ineffective_changes": array(string(500), 5)})
CANDIDATE = obj({"id": ID, "product_id": ID, "validation_state": enum("passed"),
                 "amount": POSITIVE, "term_months": {"type": "integer", "minimum": 1, "maximum": 600},
                 "monthly_payment": POSITIVE, "total_cost": POSITIVE,
                 "purchase_shortfall": {**POSITIVE, "type": ["number", "null"]}})
DIAGNOSIS = obj({"source": enum("prototype_rules"),
                 "outcome": enum("approved", "action_required", "declined", "insufficient_data"),
                 "obstacles": array(OBSTACLE, 6), "candidates": array(CANDIDATE, 2)})
METRICS = obj({"minimum_balance": MONEY, "cash_gap": POSITIVE,
               "first_gap_date": {**DAY, "type": ["string", "null"]},
               "loan_payment": POSITIVE, "min_payment_reserve": NULL_MONEY})
SIGNAL = obj({"id": ID, "kind": enum("income_drop", "expense_growth", "client_concentration", "large_transaction"),
              "reliability": enum("low", "medium", "high")})
CASHFLOW = obj({"status": enum("ok", "insufficient_data"),
                "model_mode": enum("history_forecast", "aggregate_estimate", "unavailable"),
                "baseline": {**METRICS, "type": ["object", "null"]},
                "scenario": {**METRICS, "type": ["object", "null"]},
                "signals": array(SIGNAL, 10), "warnings": array(string(), 30)})
CONTEXT = obj({"context_id": ID, "data_origin": enum("synthetic", "user_provided_unverified"),
               "cashflow": CASHFLOW, "diagnosis": DIAGNOSIS}, ["context_id", "data_origin"])
REQUEST = obj({"schema_version": enum("1.0"), "question": string(2000), "context": CONTEXT,
               "history": array(obj({"context_id": ID, "question": string(2000), "intent": INTENT}), 4)},
              ["schema_version", "question", "context"])
PLAN = obj({"intent": INTENT})
RESPONSE = obj({"schema_version": enum("1.0"), "context_id": ID,
                "mode": enum("llm", "template"), "model": {"type": ["string", "null"], "maxLength": 200},
                "fallback_reason": {"type": ["string", "null"],
                                    "enum": [None, "disabled", "unavailable", "invalid_output", "busy", "routing_conflict"]},
                "model_intent": {"type": ["string", "null"], "enum": [None, *INTENTS]},
                "intent": INTENT, "answer": string(40000),
                "citations": array(obj({"path": string(240), "value": {}}), 160),
                "suggested_questions": array(string(200), 4),
                "requires_human": {"type": "boolean"}, "warnings": array(string(), 35)})


def validate(value, schema, path="$"):
    """Validate the deliberately small JSON Schema subset above (no dependencies)."""
    kinds = schema.get("type")
    kinds = kinds if isinstance(kinds, list) else [kinds] if kinds else []
    types = {"null": value is None, "object": isinstance(value, dict),
             "array": isinstance(value, list), "string": isinstance(value, str),
             "boolean": isinstance(value, bool),
             "integer": isinstance(value, int) and not isinstance(value, bool),
             "number": isinstance(value, (int, float)) and not isinstance(value, bool)}
    if kinds and not any(types.get(kind, False) for kind in kinds):
        raise ValidationError(f"{path}: неверный тип")
    if "enum" in schema and value not in schema["enum"]:
        raise ValidationError(f"{path}: недопустимое значение")
    if value is None:
        return
    if types["number"]:
        if not math.isfinite(value) or not schema.get("minimum", -math.inf) <= value <= schema.get("maximum", math.inf):
            raise ValidationError(f"{path}: число вне диапазона")
    if isinstance(value, str):
        if not schema.get("minLength", 0) <= len(value) <= schema.get("maxLength", math.inf):
            raise ValidationError(f"{path}: неверная длина строки")
        if any(ord(c) < 32 and c not in "\n\r\t" for c in value):
            raise ValidationError(f"{path}: управляющие символы запрещены")
        if schema.get("pattern") and not re.fullmatch(schema["pattern"], value):
            raise ValidationError(f"{path}: неверный формат")
        if schema.get("format") == "date":
            try:
                if date.fromisoformat(value).isoformat() != value:
                    raise ValueError()
            except ValueError:
                raise ValidationError(f"{path}: нужна дата YYYY-MM-DD") from None
    if isinstance(value, dict):
        properties = schema.get("properties", {})
        if any(key not in value for key in schema.get("required", [])):
            raise ValidationError(f"{path}: отсутствуют обязательные поля")
        if schema.get("additionalProperties") is False and value.keys() - properties.keys():
            raise ValidationError(f"{path}: неизвестные поля запрещены")
        for key in value.keys() & properties.keys():
            validate(value[key], properties[key], f"{path}.{key}")
    if isinstance(value, list):
        if len(value) > schema.get("maxItems", math.inf):
            raise ValidationError(f"{path}: слишком много элементов")
        if "items" in schema:
            for i, item in enumerate(value):
                validate(item, schema["items"], f"{path}[{i}]")


def validate_request(payload):
    validate(payload, REQUEST)
    context = payload["context"]
    if not payload["question"].strip():
        raise ValidationError("$.question: пустой вопрос")
    if any(turn["context_id"] != context["context_id"] for turn in payload.get("history", [])):
        raise ValidationError("$.history: история другого контекста; начните новый диалог")
    diagnosis = context.get("diagnosis")
    if diagnosis:
        obstacles, candidates = diagnosis["obstacles"], diagnosis["candidates"]
        if len({c["product_id"] for c in candidates}) > 1:
            raise ValidationError("$.context.diagnosis: сравниваются варианты одного продукта")
        if len({c["id"] for c in candidates}) != len(candidates) or len({o["id"] for o in obstacles}) != len(obstacles):
            raise ValidationError("$.context.diagnosis: повторяющиеся ID")
        if candidates and (diagnosis["outcome"] in ("declined", "insufficient_data") or
                           any(o["kind"] in ("stop_factor", "missing_data", "product_mismatch") for o in obstacles)):
            raise ValidationError("$.context.diagnosis: кандидаты противоречат активным препятствиям")
        if diagnosis["outcome"] == "approved" and obstacles:
            raise ValidationError("$.context.diagnosis: одобрение противоречит препятствиям")
    flow = context.get("cashflow")
    if flow:
        ready = flow["status"] == "ok"
        if ready != (flow["baseline"] is not None and flow["scenario"] is not None):
            raise ValidationError("$.context.cashflow: результат и метрики не согласованы")
        if not ready and (flow["baseline"] is not None or flow["scenario"] is not None):
            raise ValidationError("$.context.cashflow: метрики без результата")
        if ready == (flow["model_mode"] == "unavailable"):
            raise ValidationError("$.context.cashflow: режим не соответствует результату")
        if len({s["id"] for s in flow["signals"]}) != len(flow["signals"]):
            raise ValidationError("$.context.cashflow: повторяющиеся сигналы")
        for metrics in (flow["baseline"], flow["scenario"]):
            if metrics and ((metrics["cash_gap"] > 0) != (metrics["first_gap_date"] is not None)
                            or abs(metrics["cash_gap"] - max(0, -metrics["minimum_balance"])) > .02):
                raise ValidationError("$.context.cashflow: противоречивый кассовый разрыв")
    return payload
