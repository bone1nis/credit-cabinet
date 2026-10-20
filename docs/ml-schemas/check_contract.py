#!/usr/bin/env python3
"""
Приёмка ML-сервисов: проверяет, что работающие сервисы отвечают по контракту docs/ml-contract.md.

    pip install jsonschema
    python docs/ml-schemas/check_contract.py \
        --services http://localhost:8001 --scoring http://localhost:8002 --assistant http://localhost:8003

Любой из трёх адресов можно не указывать — проверяется только то, что передано. Код возврата 0 — всё в порядке.
Запросы берутся из docs/ml-examples; ответы проверяются JSON Schema из этой папки.
"""
import argparse, json, os, sys, time, urllib.error, urllib.request
import jsonschema

HERE = os.path.dirname(os.path.abspath(__file__))
EXAMPLES = os.path.join(HERE, "..", "ml-examples")
failures, rows = [], []

def load(path):
    with open(path, encoding="utf-8") as f: return json.load(f)

def schema(name): return load(os.path.join(HERE, f"{name}.schema.json"))
def example(name): return load(os.path.join(EXAMPLES, name))

def call(method, url, body=None, timeout=60):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json"})
    started = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode() or "null"), time.time() - started
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try: payload = json.loads(raw)
        except ValueError: payload = None
        return e.code, payload, time.time() - started
    except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
        return None, str(e), time.time() - started

def check(title, ok, detail="", seconds=None, limit=None):
    slow = limit is not None and seconds is not None and seconds > limit
    status = "OK " if ok and not slow else "FAIL"
    if not ok or slow: failures.append(title)
    rows.append((status, title, f"{seconds:.2f} с" if seconds is not None else "", detail + (f" (медленнее {limit} с)" if slow else "")))

def validate(title, response, schema_name, seconds, limit):
    status, payload, _ = response
    if status != 200:
        return check(title, False, f"HTTP {status}: {payload}", seconds, limit)
    try:
        jsonschema.validate(payload, schema(schema_name), format_checker=jsonschema.FormatChecker())
        check(title, True, "", seconds, limit)
        return payload
    except jsonschema.ValidationError as e:
        check(title, False, f"{'/'.join(map(str, e.absolute_path))}: {e.message}", seconds, limit)

def expect_error(title, response, status, code):
    got, payload, sec = response
    ok = got == status and isinstance(payload, dict) and payload.get("error", {}).get("code") == code
    try:
        if ok: jsonschema.validate(payload, schema("error"))
    except jsonschema.ValidationError as e:
        ok = False
    check(title, ok, "" if ok else f"ожидали {status} / {code}, получили {got} / {payload}", sec, 2)

def services(base):
    r = call("GET", f"{base}/health"); check("ml-services /health", r[0] == 200, str(r[1]), r[2], 2)
    r = call("GET", f"{base}/company/7701234567"); validate("GET /company/7701234567", r, "company.response", r[2], 2)
    if r[0] == 200:
        check("  Пекарня: компания действующая", r[1].get("status") == "active")
    expect_error("GET /company/<несуществующий> → 404 company_not_found (режим UNKNOWN_INN_MODE=not_found)", call("GET", f"{base}/company/7700000001"), 404, "company_not_found")
    expect_error("GET /company/123 → 400 invalid_inn", call("GET", f"{base}/company/123"), 400, "invalid_inn")
    r = call("GET", f"{base}/credit-history/7701234567"); validate("GET /credit-history/7701234567", r, "credit-history.response", r[2], 2)
    r = call("POST", f"{base}/recommend", example("recommend.request.json")); p = validate("POST /recommend", r, "recommend.response", r[2], 2)
    if p: check("  «купить печь» → equipment", p.get("product_code") == "equipment", p.get("product_code"))
    # тестовые компании: обязательные ИНН из docs/ml-tasks.md
    for inn, status in [("7802345671", "active"), ("6658123450", "active"), ("7715432109", "active"), ("7725987650", "active"), ("5047123456", "liquidated"), ("500312345678", "active")]:
        r = call("GET", f"{base}/company/{inn}")
        check(f"  тестовая компания {inn}", r[0] == 200 and isinstance(r[1], dict) and r[1].get("status") == status, f"HTTP {r[0]}", r[2], 2)

def scoring(base):
    r = call("GET", f"{base}/health"); check("ml-scoring /health", r[0] == 200, str(r[1]), r[2], 2)
    req = example("score.request.json")
    r = call("POST", f"{base}/score", req); p = validate("POST /score (Пекарня)", r, "score.response", r[2], 2)
    if p: check("  есть 3–6 факторов «за/против» с текстом по-русски", 3 <= len(p["factors"]) <= 6 and any("а" <= c.lower() <= "я" for f in p["factors"] for c in f["text"]), f"{len(p['factors'])} факторов")
    # «а что если»: увеличение суммы не должно повышать оценку
    scores = []
    for amount in (1_000_000, 2_000_000, 3_000_000, 4_500_000, 6_000_000):
        q = call("POST", f"{base}/score", {**req, "requested_amount": amount}); scores.append(q[1]["score"] if q[0] == 200 else None)
    check("  монотонность: больше сумма — оценка не выше", None not in scores and all(a >= b for a, b in zip(scores, scores[1:])), f"оценки {scores}")
    q = call("POST", f"{base}/score", {**req, "max_overdue_days_12m": 60, "current_overdue_days": 0})
    check("  просрочки снижают оценку", q[0] == 200 and p and q[1]["score"] < p["score"], f"{p and p['score']} → {q[1].get('score') if isinstance(q[1], dict) else q[1]}")
    a = call("POST", f"{base}/score", req); b = call("POST", f"{base}/score", req)
    check("  детерминированность: тот же запрос — тот же ответ", a[0] == 200 and a[1] == b[1])
    bad = call("POST", f"{base}/score", {"inn": "1"})
    check("  неполный запрос → 400/422 с телом ошибки", bad[0] in (400, 422) and isinstance(bad[1], dict), f"HTTP {bad[0]}", bad[2], 2)

def assistant(base):
    r = call("GET", f"{base}/health"); check("ml-assistant /health", r[0] == 200, str(r[1]), r[2], 2)
    r = call("POST", f"{base}/assistant/review", example("assistant-review.request.json")); p = validate("POST /assistant/review", r, "assistant-review.response", r[2], 30)
    if p:
        rec = p["recommendation"]; co = p.get("counter_offer")
        ok = rec != "counter_offer" or (co and co["amount"] < 4_500_000 and 12 <= co["term_months"] <= 60)
        check("  рекомендация согласована с продуктом (меньше запрошенной суммы, срок в границах)", bool(ok), json.dumps(co, ensure_ascii=False))
        check("  комментарий клиенту — не меньше 20 символов", len(p["comment_for_client"].strip()) >= 20)
    r = call("POST", f"{base}/assistant/advice", example("assistant-advice.request.json")); validate("POST /assistant/advice", r, "assistant-advice.response", r[2], 30)

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--services"); ap.add_argument("--scoring"); ap.add_argument("--assistant")
    args = ap.parse_args()
    if not (args.services or args.scoring or args.assistant): ap.error("укажите хотя бы один сервис")
    if args.services: services(args.services.rstrip("/"))
    if args.scoring: scoring(args.scoring.rstrip("/"))
    if args.assistant: assistant(args.assistant.rstrip("/"))
    width = max(len(r[1]) for r in rows)
    for status, title, sec, detail in rows: print(f"{status}  {title.ljust(width)}  {sec:>8}  {detail}")
    print(f"\nПроверок: {len(rows)}, провалено: {len(failures)}")
    sys.exit(1 if failures else 0)

if __name__ == "__main__": main()
