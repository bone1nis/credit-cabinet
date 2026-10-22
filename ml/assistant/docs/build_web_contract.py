"""Illustrative public web envelopes; internal ML snake_case contract stays separate."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parents[1]
sys.path.insert(0, str(ROOT))
from assistant_service.contract import INTENT, array, enum, obj, string  # noqa: E402


def main():
    def write(path, value):
        path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    turn = obj({"contextId": string(80), "question": string(2000), "intent": INTENT})
    shared = {"question": string(2000), "contextId": {"type": ["string", "null"], "maxLength": 80}, "history": array(turn, 4)}
    financial = json.loads((REPO / "docs/ml-examples/cashflow.request.json").read_text(encoding="utf-8"))
    example = json.loads((ROOT / "examples/cashflow.response.json").read_text(encoding="utf-8"))
    names = {"context_id": "contextId", "fallback_reason": "fallbackReason", "model_intent": "modelIntent",
             "suggested_questions": "suggestedQuestions", "requires_human": "requiresHuman"}
    response = {names.get(key, key): value for key, value in example.items() if key != "schema_version"}
    write(REPO / "docs/ml-examples/chat-cashflow.request.json", {"question": "Что делать дальше?", "financialData": financial, "history": []})
    write(REPO / "docs/ml-examples/chat-application.request.json", {"question": "Почему заявка не прошла?", "expectedVersion": 1, "history": []})
    write(REPO / "docs/ml-examples/chat.response.json", response)
    draft = {"$schema": "https://json-schema.org/draft/2020-12/schema"}
    write(REPO / "docs/ml-schemas/chat-application.request.schema.json", {**draft, **obj({**shared,
        "expectedVersion": {"type": "integer", "minimum": 1}}, ["question", "expectedVersion"])})
    write(REPO / "docs/ml-schemas/chat-cashflow.request.schema.json", {**draft, **obj({**shared,
        "financialData": {"type": "object", "required": ["opening_balance"], "properties": {
            "opening_balance": {"type": "number", "minimum": -1e12, "maximum": 1e12}},
            "description": "Full AnalyzeRequest is defined in ml/cashflow/docs/openapi.json"}}, ["question", "financialData"])})
    write(REPO / "docs/ml-schemas/chat.response.schema.json", {**draft, **obj({
        "contextId": string(80), "mode": enum("llm", "template"), "model": {"type": ["string", "null"], "maxLength": 200},
        "fallbackReason": {"enum": [None, "disabled", "unavailable", "invalid_output", "busy", "routing_conflict"]},
        "intent": INTENT, "modelIntent": {"enum": [None, *INTENT["enum"]]}, "answer": string(40000),
        "citations": array(obj({"path": string(240), "value": {}}), 160), "suggestedQuestions": array(string(200), 4),
        "requiresHuman": {"type": "boolean"}, "warnings": array(string(1200), 35)})})


if __name__ == "__main__":
    main()
