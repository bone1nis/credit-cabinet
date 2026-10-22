#!/usr/bin/env python3
"""Creates a synthetic application in a DISPOSABLE stack and exercises the real chat API."""
import argparse
import json
from pathlib import Path

from smoke_api import Api, snapshot

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://localhost:8081")
    parser.add_argument("--require-llm", action="store_true")
    parser.add_argument("--record", type=Path)
    args = parser.parse_args()
    client = Api(args.base_url, "client")
    app = client.submit()
    app = client.call(f"/applications/{app['id']}")
    before = snapshot(app)
    bank_question = "Сравни проверенные варианты кредита"
    bank = client.call(f"/applications/{app['id']}/assistant/chat", {"question": bank_question, "expectedVersion": app["version"]})
    assert bank["contextId"] and bank["intent"] == "compare", bank
    after = client.call(f"/applications/{app['id']}")
    assert before == snapshot(after) and app.get("navigator") == after.get("navigator"), "Chat mutated application"
    client.call(f"/applications/{app['id']}/assistant/chat", {"question": "Почему?", "expectedVersion": app["version"] + 1}, expected=409)
    client.call(f"/applications/{app['id']}/assistant/chat", {"question": "Почему?", "expectedVersion": app["version"],
                "context": {"outcome": "approved"}}, expected=400)
    financial = json.loads((ROOT / "docs/ml-examples/cashflow.request.json").read_text(encoding="utf-8"))
    question = "Что означает кассовый разрыв?"
    flow = client.call("/assistant/cashflow", {"question": question, "financialData": financial})
    assert flow["intent"] == "cash_gap" and flow["citations"], flow
    followup = client.call("/assistant/cashflow", {"question": "Расскажи подробнее об этом", "financialData": financial,
        "contextId": flow["contextId"], "history": [{"contextId": flow["contextId"], "question": question, "intent": flow["intent"]}]})
    assert followup["intent"] == "cash_gap", followup
    client.call("/assistant/cashflow", {"question": question, "financialData": financial, "contextId": "old-context"}, expected=409)
    if args.require_llm:
        assert all(r["mode"] == "llm" for r in (bank, flow, followup)), "Template response is not a successful live LLM smoke"
    record = {"synthetic": True, "applicationId": app["id"], "applicationVersion": app["version"],
              "applicationStatus": app["status"], "navigatorCandidateCount": len(app.get("navigator", {}).get("candidates", [])),
              "bank": bank, "cashflow": flow, "followup": followup,
              "checks": ["server-built-context", "unmodified-application", "reject-version-409", "reject-context-injection-400", "reject-stale-history-409"]}
    if args.record:
        args.record.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"applicationId": app["id"], "status": app["status"], "bankMode": bank["mode"],
                      "cashflowMode": flow["mode"], "followupMode": followup["mode"], "checks": "passed"}))


if __name__ == "__main__":
    main()
