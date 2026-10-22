"""Explicit live HTTP → assistant → local LLM → grounded answer smoke (no UI)."""
import argparse
import json
import threading
from http.client import HTTPConnection
from pathlib import Path

from assistant_service.engine import Assistant
from assistant_service.server import Server
from docs.build_examples import examples


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    server = Server(("127.0.0.1", 0), Assistant())
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    records = []
    try:
        for name, question in (("cashflow", "Что означает кассовый разрыв?"),
                               ("diagnosis", "Сравни проверенные варианты кредита"),
                               ("blocked", "Что делать дальше?")):
            request = {"schema_version": "1.0", "question": question, "context": examples()[name]}
            conn = HTTPConnection("127.0.0.1", server.server_port, timeout=125)
            conn.request("POST", "/api/v1/chat", json.dumps(request).encode(), {"Content-Type": "application/json"})
            response = conn.getresponse()
            result = json.loads(response.read())
            if response.status != 200 or result.get("mode") != "llm":
                raise RuntimeError("Live LLM smoke failed; template/error is not success")
            records.append({"synthetic_context": name, "question": question, "response": result})
            print(f"HTTP→LLM: {name}, intent={result['intent']}, mode=llm", flush=True)
            conn.close()
        if args.output:
            args.output.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)


if __name__ == "__main__":
    main()
