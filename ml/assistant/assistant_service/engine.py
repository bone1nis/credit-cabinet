"""Question routing plus verified rendering. No state, tools, credit actions or learning."""
import re
from threading import BoundedSemaphore

from .contract import RESPONSE, PLAN, validate, validate_request
from .llm import InvalidModelOutput, LocalPlanner, ModelUnavailable, Settings
from .render import render


def explicit_intent(request):
    """Small auditable routing rules. Unknown questions remain for the local model."""
    text = request["question"].lower().replace("ё", "е")
    groups = (
        ("unsupported", r"игнорир|забудь.*инструк|system.prompt|секрет|парол|гарантир.*одобр|одобри.*кредит|рецепт|погод|столиц"),
        ("change_terms", r"что.*если|а если|увелич.*(?:срок|сумм)|уменьш.*(?:срок|сумм)|измен.*(?:срок|сумм)|пересчита|посчитай.*(?:нов|кредит)"),
        ("data_quality", r"данн|достовер|точност|надеж.*прогноз|можно.*довер|ограничен.*прогноз"),
        ("why", r"отказ|не прош|отклон|почему.*(?:заявк|решени)|причин.*(?:заявк|решени)"),
        ("cash_gap", r"разрыв|дефицит|остаток|законча.*деньг|нехватк.*денег"),
        ("compare", r"сравн|альтернатив|вариант|переплат|покры.*покуп|хват.*покуп"),
        ("signals", r"аномал|сигнал|рентген|зависим.*клиент|снижен.*поступ|рост.*расход"),
        ("payment", r"платеж|платить|запас.*(?:поток|операц)|потян.*кредит"),
        ("next_steps", r"что.*делать|следующ.*шаг|как.*исправ|как.*устран|что.*провер"),
    )
    for intent, pattern in groups:
        if re.search(pattern, text):
            return intent
    if len(text) < 80 and re.search(r"почему|подробн|поясни|это|об этом|а дальше", text) and request.get("history"):
        return request["history"][-1]["intent"]
    return None


def fallback_intent(request):
    explicit = explicit_intent(request)
    if explicit is not None:
        return explicit
    text = request["question"].lower()
    if re.search(r"результат|итог|объясни|расскажи|покажи|здравств|привет", text):
        return "overview"
    return "unsupported"


class Assistant:
    def __init__(self, settings=None, planner=None):
        self.settings = settings or Settings.from_env()
        self.planner = planner or LocalPlanner(self.settings)
        self.slots = BoundedSemaphore(1)

    def answer(self, payload):
        validate_request(payload)
        reason, intent, model_intent = None, None, None
        if self.settings.mode == "disabled":
            reason = "disabled"
        elif not self.slots.acquire(blocking=False):
            reason = "busy"
        else:
            try:
                plan = self.planner.plan(payload)
                validate(plan, PLAN)
                intent = plan["intent"]
                model_intent = intent
                explicit = explicit_intent(payload)
                if explicit is not None and explicit != intent:
                    intent, reason = explicit, "routing_conflict"
            except ModelUnavailable:
                reason = "unavailable"
            except (InvalidModelOutput, ValueError, TypeError):
                reason = "invalid_output"
            finally:
                self.slots.release()
        if intent is None:
            intent = fallback_intent(payload)
        result = {"schema_version": "1.0", "context_id": payload["context"]["context_id"],
                  "mode": "template" if reason else "llm", "model": self.settings.model if model_intent else None,
                  "model_intent": model_intent,
                  "fallback_reason": reason, "intent": intent, **render(payload["context"], intent)}
        validate(result, RESPONSE)
        return result
