"""Small bounded INTERNAL service, not a browser/authentication backend."""
import argparse
import hmac
import json
import os
import socket
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import BoundedSemaphore

from .contract import ValidationError
from .engine import Assistant

ROOT = Path(__file__).resolve().parents[1]
MAX_BODY = 131072


def strict_json(data):
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError("duplicate key")
            result[key] = value
        return result

    def bad_constant(value):
        raise ValueError("nonfinite number")

    return json.loads(data, object_pairs_hook=pairs, parse_constant=bad_constant)


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 8

    def __init__(self, address, assistant=None, token=""):
        self.assistant = assistant or Assistant()
        self.token = token
        self.capacity = BoundedSemaphore(8)
        super().__init__(address, Handler)

    def process_request(self, request, client_address):
        if not self.capacity.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.capacity.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.capacity.release()


class Handler(BaseHTTPRequestHandler):
    server_version = "CreditAssistant/1.0"

    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def log_message(self, *args):
        pass  # No questions, context, credentials or model output in HTTP logs.

    def reply(self, status, value):
        data = json.dumps(value, ensure_ascii=False, allow_nan=False).encode("utf-8")
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError, socket.timeout):
            pass

    def error(self, status, code, message):
        self.reply(status, {"code": code, "message": message})

    def authorized(self):
        expected = "Bearer " + self.server.token
        if self.server.token and not hmac.compare_digest(self.headers.get("Authorization", "").encode(), expected.encode()):
            self.error(401, "unauthorized", "Требуется авторизация сервиса")
            return False
        return True

    def do_GET(self):
        if self.path == "/health":
            self.reply(200, {"status": "ok", "service": "credit-assistant", "schema_version": "1.0",
                             "llm_mode": self.server.assistant.settings.mode,
                             "model_connectivity": "not_checked"})
        elif self.authorized():
            if self.path == "/openapi.json":
                self.reply(200, json.loads((ROOT / "docs/openapi.json").read_text(encoding="utf-8")))
            else:
                self.error(404, "not_found", "Маршрут не найден")

    def do_POST(self):
        if not self.authorized():
            return
        if self.path != "/api/v1/chat":
            self.error(404, "not_found", "Маршрут не найден")
            return
        if self.headers.get("Transfer-Encoding") or len(self.headers.get_all("Content-Length", [])) != 1:
            self.error(411, "length_required", "Нужен один Content-Length, chunked не поддерживается")
            return
        if self.headers.get("Content-Type", "").split(";")[0].lower() != "application/json":
            self.error(415, "unsupported_media_type", "Нужен application/json")
            return
        try:
            size = int(self.headers["Content-Length"])
            if not 0 < size <= MAX_BODY:
                self.error(413, "payload_too_large", "Размер запроса должен быть 1..131072 байт")
                return
            chunks, remaining, deadline = [], size, time.monotonic() + 10
            while remaining:
                left = deadline - time.monotonic()
                if left <= 0:
                    raise TimeoutError()
                self.connection.settimeout(left)
                chunk = self.rfile.read1(min(remaining, 16384))
                if not chunk:
                    raise ValueError()
                remaining -= len(chunk)
                chunks.append(chunk)
            payload = strict_json(b"".join(chunks).decode("utf-8"))
        except (UnicodeError, ValueError, RecursionError):
            self.error(400, "invalid_json", "Некорректный JSON/Content-Length")
            return
        except (TimeoutError, OSError):
            self.error(408, "request_timeout", "Истекло время чтения запроса")
            return
        try:
            self.reply(200, self.server.assistant.answer(payload))
        except ValidationError as error:
            self.error(422, "validation_failed", str(error))
        except Exception:
            self.error(500, "internal_error", "Не удалось обработать запрос")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8003)
    args = parser.parse_args()
    token = os.getenv("ASSISTANT_SERVICE_TOKEN", "")
    if args.host not in ("127.0.0.1", "localhost", "::1") and len(token) < 32:
        parser.error("Для сетевого bind нужен ASSISTANT_SERVICE_TOKEN длиной не менее 32 символов")
    server = Server((args.host, args.port), token=token)
    print(f"credit-assistant listening on {args.host}:{args.port}; no persistent chat storage", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
