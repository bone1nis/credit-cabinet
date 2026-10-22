"""Run the synthetic intent suite in template or real local-LLM mode. Not a banking metric."""
import argparse
import hashlib
import json
import statistics
import time
from pathlib import Path

from assistant_service.engine import Assistant
from assistant_service.llm import Settings, SYSTEM
from docs.build_examples import examples

ROOT = Path(__file__).resolve().parent


def run(mode):
    settings = Settings.from_env()
    if mode == "template":
        settings = Settings(mode="disabled")
    assistant = Assistant(settings)
    contexts = examples()
    rows = []
    for case in json.loads((ROOT / "evaluation/cases.json").read_text(encoding="utf-8")):
        context = contexts[case["context"]]
        request = {"schema_version": "1.0", "question": case["question"], "context": context,
                   "history": [{"context_id": context["context_id"], **h} for h in case.get("history", [])]}
        start = time.monotonic()
        result = assistant.answer(request)
        elapsed = time.monotonic() - start
        grounded = True
        for citation in result["citations"]:
            value = context
            for key in citation["path"].split("."):
                value = value[int(key)] if isinstance(value, list) else value[key]
            grounded &= value == citation["value"]
        row = {"id": case["id"], "expected_intent": case["intent"], "actual_intent": result["intent"],
               "intent_match": result["intent"] == case["intent"], "grounded": grounded,
               "model_intent": result["model_intent"],
               "model_intent_match": result["model_intent"] == case["intent"] if result["model_intent"] else None,
               "mode": result["mode"], "fallback_reason": result["fallback_reason"], "seconds": round(elapsed, 3)}
        rows.append(row)
        print(json.dumps(row, ensure_ascii=False), flush=True)
    times = sorted(r["seconds"] for r in rows)
    report = {"suite": "synthetic-development-v1-not-held-out", "cases": len(rows),
              "model": settings.model if mode == "llm" else None,
              "prompt_sha256": hashlib.sha256(SYSTEM.encode()).hexdigest(),
              "intent_matches": sum(r["intent_match"] for r in rows),
              "grounded_citation_cases": sum(r["grounded"] for r in rows),
              "llm_answers": sum(r["mode"] == "llm" for r in rows),
              "model_responses": sum(r["model_intent"] is not None for r in rows),
              "model_intent_matches": sum(r["model_intent_match"] is True for r in rows),
              "routing_conflicts": sum(r["fallback_reason"] == "routing_conflict" for r in rows),
              "median_seconds": round(statistics.median(times), 3),
              "p95_seconds": times[max(0, int(len(times) * .95) - 1)], "results": rows}
    # A missing/rejected model response must never masquerade as real-model evaluation.
    # Routing conflicts are explicit template decisions, not successful LLM answers.
    passed = all(r["intent_match"] and r["grounded"] and
                 (mode != "llm" or r["model_intent"] is not None) for r in rows)
    report["all_cases_passed"] = passed
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=("template", "llm"), default="template")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    report = run(args.mode)
    if args.output:
        args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "results"}, ensure_ascii=False))
    raise SystemExit(0 if report["all_cases_passed"] else 1)


if __name__ == "__main__":
    main()
