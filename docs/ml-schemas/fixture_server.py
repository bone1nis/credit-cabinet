#!/usr/bin/env python3
"""
Фикстурный сервер: отдаёт примеры из docs/ml-examples как ответы ML-сервисов (только стандартная библиотека).
Нужен, чтобы backend мог работать в режиме Integrations:Mode=Http до готовности настоящих ml-сервисов
и чтобы ML-команда видела, как должны выглядеть ответы. Это НЕ модель: на любой запрос ответ один и тот же.

    python docs/ml-schemas/fixture_server.py --port 8000     # один порт для всех трёх «сервисов»
"""
import argparse, json, os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

EXAMPLES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ml-examples")

def example(name):
    with open(os.path.join(EXAMPLES, name), encoding="utf-8") as f: return json.load(f)

class Handler(BaseHTTPRequestHandler):
    def send(self, status, payload):
        raw = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status); self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)

    def error(self, status, code, message): self.send(status, {"error": {"code": code, "message": message}})

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/health": return self.send(200, {"status": "ok", "fixture": True})
        for prefix, name in (("/company/", "company.response.json"), ("/credit-history/", "credit-history.response.json")):
            if path.startswith(prefix):
                inn = path[len(prefix):]
                if not inn.isdigit() or len(inn) not in (10, 12): return self.error(400, "invalid_inn", "ИНН — 10 или 12 цифр")
                if inn != "7701234567": return self.error(404, "company_not_found", f"Компания с ИНН {inn} не найдена")
                return self.send(200, example(name))
        self.error(404, "not_found", "Нет такого метода")

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        try: json.loads(self.rfile.read(length) or b"null")
        except ValueError: return self.error(400, "invalid_json", "Тело запроса не JSON")
        routes = {"/score": "score.response.json", "/recommend": "recommend.response.json",
                  "/assistant/review": "assistant-review.response.json", "/assistant/advice": "assistant-advice.response.json"}
        name = routes.get(self.path.split("?")[0])
        if name: return self.send(200, example(name))
        self.error(404, "not_found", "Нет такого метода")

    def log_message(self, fmt, *args): print(self.address_string(), fmt % args, flush=True)

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--port", type=int, default=8000); ap.add_argument("--host", default="127.0.0.1")
    a = ap.parse_args()
    print(f"Фикстурный сервер на http://{a.host}:{a.port} (примеры из docs/ml-examples)", flush=True)
    ThreadingHTTPServer((a.host, a.port), Handler).serve_forever()
