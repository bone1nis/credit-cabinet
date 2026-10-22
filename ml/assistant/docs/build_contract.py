"""Generate checked-in JSON schemas and internal OpenAPI from runtime constants."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from assistant_service.contract import CONTEXT, PLAN, REQUEST, RESPONSE  # noqa: E402


def write(name, value):
    (ROOT / "docs" / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    for name, schema in (("request", REQUEST), ("response", RESPONSE), ("context", CONTEXT), ("plan", PLAN)):
        write(f"{name}.schema.json", {"$schema": "https://json-schema.org/draft/2020-12/schema", **schema})
    content = lambda schema: {"application/json": {"schema": schema}}
    error = {"type": "object", "required": ["code", "message"],
             "properties": {"code": {"type": "string"}, "message": {"type": "string"}}}
    errors = (("400", "Invalid JSON"), ("401", "Missing/wrong service token"),
              ("408", "Read timeout"), ("411", "Fixed Content-Length required"),
              ("413", "Maximum 128 KiB"), ("415", "Need application/json"),
              ("422", "Invalid or inconsistent snapshot/history"), ("500", "Internal failure"))
    responses = {code: {"description": desc, "content": content(error)} for code, desc in errors}
    responses["200"] = {"description": "LLM-routed or explicitly marked template answer", "content": content(RESPONSE)}
    chat = {"summary": "Explain trusted public snapshot; no credit action",
            "requestBody": {"required": True, "content": content(REQUEST)}, "responses": responses}
    health = {"summary": "Liveness only; does not prove model readiness", "security": [],
              "responses": {"200": {"description": "Process alive"}}}
    spec = {"openapi": "3.1.0", "info": {"title": "Credit assistant — INTERNAL ML service", "version": "1.0.0"},
            "servers": [{"url": "http://127.0.0.1:8003"}], "security": [{"serviceToken": []}],
            "components": {"securitySchemes": {"serviceToken": {"type": "http", "scheme": "bearer"}}},
            "paths": {"/health": {"get": health}, "/api/v1/chat": {"post": chat}}}
    write("openapi.json", spec)


if __name__ == "__main__":
    main()
