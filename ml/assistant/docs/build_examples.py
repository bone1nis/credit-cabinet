"""Reproducible synthetic snapshots, plus projection of the real cashflow engine."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT.parent / "cashflow")]
from assistant_service.cashflow_adapter import from_cashflow  # noqa: E402
from assistant_service.engine import Assistant  # noqa: E402
from assistant_service.llm import Settings  # noqa: E402
from ml_service.engine import analyze  # noqa: E402


def examples():
    source = json.loads((ROOT.parents[1] / "docs/ml-examples/cashflow.request.json").read_text(encoding="utf-8"))
    analysis = analyze(source)
    flow = from_cashflow(analysis, "demo-cashflow-v1")
    diagnosis = {"context_id": "demo-diagnosis-v1", "data_origin": "synthetic", "diagnosis": {
        "source": "prototype_rules", "outcome": "action_required", "obstacles": [{
            "id": "payment-1", "kind": "payment_limit",
            "explanation": "По демонстрационной проверке платёж исходного запроса превышает допустимый.",
            "actions": ["Сравните проверенные варианты и передайте выбор сотруднику."],
            "ineffective_changes": []}], "candidates": [
                {"id": "A", "product_id": "demo-business", "validation_state": "passed", "amount": 1000000,
                 "term_months": 12, "monthly_payment": 95000, "total_cost": 1140000, "purchase_shortfall": 300000},
                {"id": "B", "product_id": "demo-business", "validation_state": "passed", "amount": 1300000,
                 "term_months": 24, "monthly_payment": 68000, "total_cost": 1632000, "purchase_shortfall": 0}]}}
    blocked = {"context_id": "demo-stop-v1", "data_origin": "synthetic", "diagnosis": {
        "source": "prototype_rules", "outcome": "declined", "obstacles": [{
            "id": "stop-1", "kind": "stop_factor", "explanation": "В прототипе обнаружен подтверждённый стоп-фактор.",
            "actions": ["При ошибке в сведениях запросите проверку источника у сотрудника."],
            "ineffective_changes": ["Увеличение срока не снимает стоп-фактор."]}, {
            "id": "amount-1", "kind": "amount_limit", "explanation": "Дополнительно действует ограничение по сумме.",
            "actions": [], "ineffective_changes": ["Увеличение срока не снимает абсолютный лимит суммы."]}], "candidates": []}}
    return {"cashflow": flow, "diagnosis": diagnosis, "blocked": blocked}


def main():
    assistant = Assistant(Settings(mode="disabled"))
    target = ROOT / "examples"
    target.mkdir(exist_ok=True)
    for name, context in examples().items():
        request = {"schema_version": "1.0", "question": "Что делать дальше?", "context": context, "history": []}
        for suffix, value in (("request", request), ("response", assistant.answer(request))):
            (target / f"{name}.{suffix}.json").write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
