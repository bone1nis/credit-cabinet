"""Input validation and complete calendar-month aggregation."""
from calendar import monthrange
from datetime import date, timedelta
from math import isfinite


class InputError(ValueError):
    pass


def number(value, name, low=0, high=1e12):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise InputError(f"{name}: ожидается число")
    if not low <= value <= high or not isfinite(value):
        raise InputError(f"{name}: число должно быть в диапазоне {low}…{high}")
    return float(value)


def integer(value, name, low, high):
    result = number(value, name, low, high)
    if not result.is_integer():
        raise InputError(f"{name}: ожидается целое число")
    return int(result)


def parse_date(value, name):
    if not isinstance(value, str):
        raise InputError(f"{name}: ожидается дата YYYY-MM-DD")
    try:
        result = date.fromisoformat(value)
        if result.isoformat() != value or not 1900 <= result.year <= 2100:
            raise ValueError()
        return result
    except ValueError:
        raise InputError(f"{name}: ожидается дата YYYY-MM-DD, год 1900–2100") from None


def month_add(day, count):
    index = day.year * 12 + day.month - 1 + count
    year, month = divmod(index, 12)
    return date(year, month + 1, 1)


def month_end(day):
    return day.replace(day=monthrange(day.year, day.month)[1])


def prepare(payload):
    if not isinstance(payload, dict):
        raise InputError("Ожидается JSON-объект")
    raw = payload.get("transactions", [])
    if not isinstance(raw, list) or len(raw) > 20000:
        raise InputError("transactions: ожидается список, не более 20000 операций")
    rows, ids = [], set()
    for i, tx in enumerate(raw):
        if not isinstance(tx, dict):
            raise InputError(f"transactions[{i}]: ожидается объект")
        tx_id = tx.get("id", f"row-{i + 1}")
        if not isinstance(tx_id, str) or not tx_id or len(tx_id) > 100 or tx_id in ids:
            raise InputError(f"transactions[{i}].id: нужна уникальная непустая строка до 100 символов")
        ids.add(tx_id)
        kind = tx.get("direction")
        if kind not in ("income", "expense"):
            raise InputError(f"transactions[{i}].direction: income или expense")
        row = {"id": tx_id, "date": parse_date(tx.get("date"), f"transactions[{i}].date"),
               "amount": number(tx.get("amount"), f"transactions[{i}].amount", 0.01),
               "direction": kind}
        for key in ("category", "counterparty"):
            value = tx.get(key)
            if value is not None and (not isinstance(value, str) or not value.strip() or len(value) > 200):
                raise InputError(f"transactions[{i}].{key}: строка до 200 символов или null")
            row[key] = value.strip() if value else None
        rows.append(row)
    rows.sort(key=lambda row: (row["date"], row["id"]))
    if rows and (rows[-1]["date"] - rows[0]["date"]).days > 3660:
        raise InputError("История не должна превышать 10 лет")
    warnings = []
    start_raw, end_raw = payload.get("history_start"), payload.get("history_end")
    if ("history_start" in payload) != ("history_end" in payload):
        raise InputError("history_start и history_end передаются вместе")
    if "history_start" in payload:
        start, end = parse_date(start_raw, "history_start"), parse_date(end_raw, "history_end")
    elif rows:
        start, end = rows[0]["date"], rows[-1]["date"]
        warnings.append("Границы выписки не заданы: использованы даты крайних операций; неполные месяцы исключены.")
    else:
        start = end = None
    if start and (end < start or (end - start).days > 3660):
        raise InputError("Некорректные границы истории: допустим период до 10 лет")
    if rows and (rows[0]["date"] < start or rows[-1]["date"] > end):
        raise InputError("Операции выходят за границы history_start / history_end")
    months = []
    if start:
        cursor = start.replace(day=1)
        while cursor <= end:
            if cursor >= start and month_end(cursor) <= end:
                months.append({"month": cursor.isoformat()[:7], "income": 0.0, "expense": 0.0})
            cursor = month_add(cursor, 1)
    indexed = {m["month"]: m for m in months}
    for row in rows:
        key = row["date"].isoformat()[:7]
        if key in indexed:
            indexed[key][row["direction"]] += row["amount"]
    # Empty months INSIDE an explicitly covered statement are real zeroes.
    if months and not rows:
        warnings.append("В выписке нет операций; нули не используются для обучения прогноза.")
    return {"rows": rows, "months": months, "start": start, "end": end, "warnings": warnings}
