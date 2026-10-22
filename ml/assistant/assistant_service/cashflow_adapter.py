"""Project existing engine.analyze output into the minimum public chat context."""
from .contract import METRICS, validate_request, ValidationError


def from_cashflow(analysis, context_id):
    """Call on backend-trusted engine output; no transactions/names sent to LLM."""
    try:
        if analysis["schema_version"] != "1.0":
            raise ValidationError("Неизвестная версия cashflow")
        context = {"context_id": context_id, "data_origin": analysis["data_origin"], "cashflow": {
            "status": analysis["status"], "model_mode": analysis["model"]["mode"],
            "baseline": {key: analysis["baseline"][key] for key in METRICS["properties"]} if analysis["baseline"] else None,
            "scenario": {key: analysis["scenario"][key] for key in METRICS["properties"]} if analysis["scenario"] else None,
            "signals": [{key: s[key] for key in ("id", "kind", "reliability")} for s in analysis["signals"]],
            "warnings": analysis["warnings"]}}
        validate_request({"schema_version": "1.0", "question": "Объясни результат", "context": context})
        return context
    except (KeyError, TypeError) as error:
        raise ValidationError("Неполный cashflow результат") from error


if __name__ == "__main__":
    import argparse
    import json
    from pathlib import Path

    parser = argparse.ArgumentParser(description="Cashflow AnalyzeResponse → minimal chat context")
    parser.add_argument("analysis", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--context-id", required=True)
    args = parser.parse_args()
    result = from_cashflow(json.loads(args.analysis.read_text(encoding="utf-8")), args.context_id)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
