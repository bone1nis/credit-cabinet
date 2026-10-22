"""Local stateless JSON adapter. Run: python -m ml_service.server."""
import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from socket import timeout as SocketTimeout

from .data import InputError
from .demo import demo_payload
from .engine import analyze

ROOT = Path(__file__).resolve().parents[1]
MAX_BODY = 8 * 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    server_version = "CashflowDemo/1.0"

    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def log_message(self, fmt, *args):
        # Do not log transaction bodies or user-supplied paths.
        pass

    def reply(self, status, value, content_type="application/json; charset=utf-8"):
        body = value if isinstance(value, bytes) else json.dumps(value, ensure_ascii=False, allow_nan=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        self.wfile.write(body)

    def error(self, status, code, message):
        self.reply(status, {"error": {"code": code, "message": message}})

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/health":
            return self.reply(200, {"status": "ok", "model_version": "cashflow-statistical-v1"})
        if path == "/api/v1/demo":
            return self.reply(200, demo_payload())
        if path == "/openapi.json":
            return self.reply(200, (ROOT / "docs" / "openapi.json").read_bytes())
        if path == "/":
            return self.reply(200, {"service": "cashflow", "schema": "/openapi.json"})
        self.error(404, "NOT_FOUND", "Маршрут не найден")

    def do_POST(self):
        if self.path != "/api/v1/analyze":
            return self.error(404, "NOT_FOUND", "Маршрут не найден")
        if self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower() != "application/json":
            return self.error(415, "CONTENT_TYPE", "Используйте application/json")
        if self.headers.get("Transfer-Encoding"):
            return self.error(400, "INVALID_REQUEST", "Transfer-Encoding не поддерживается")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self.error(400, "INVALID_REQUEST", "Некорректный Content-Length")
        if not 0 < length <= MAX_BODY:
            return self.error(413, "BODY_SIZE", "Нужен непустой запрос не более 8 MiB")
        try:
            body = self.rfile.read(length)
            if len(body) != length:
                return self.error(400, "INVALID_REQUEST", "Тело запроса получено не полностью")
            def reject_constant(value):
                raise InputError(f"JSON: значение {value} недопустимо")
            payload = json.loads(body.decode("utf-8"), parse_constant=reject_constant)
            self.reply(200, analyze(payload))
        except (InputError, UnicodeDecodeError, json.JSONDecodeError, RecursionError) as exc:
            self.error(422, "INVALID_INPUT", str(exc)[:500])
        except (SocketTimeout, TimeoutError):
            self.error(408, "TIMEOUT", "Истекло время получения запроса")
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            self.error(500, "INTERNAL_ERROR", "Расчёт временно недоступен")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"ML demo: http://{args.host}:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
