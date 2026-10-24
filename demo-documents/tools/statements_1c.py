"""Синтетические выписки в формате обмена 1С (1CClientBankExchange 1.03) для демо-компаний кабинета.

Только стандартная библиотека Python: запуск из папки demo-documents — `python tools/statements_1c.py`.
Все организации, счета, банки и реквизиты вымышлены. Файл — Windows-1251, строки CRLF, полный набор полей выгрузки.
Итоги по категориям совпадают с анкетой компании из backend TestCompanies.cs; ожидаемые значения записываются
в expected-values.json (раздел "statements1c"), backend-тест сверяет их с разбором.
"""
import calendar
import json
import pathlib
import random
from datetime import date

OUT = pathlib.Path(__file__).resolve().parent.parent
TURNOVER = OUT.parent / "backend" / "src" / "CreditCabinet.Api" / "Integrations" / "AccountStatements" / "Data"
CREATED = date(2026, 10, 1)
MONTH_NAMES = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"]


def shares(total, weights):
    """Делит сумму в рублях по весам; копейки не используются, остаток — в последнюю часть."""
    parts = [round(total * w / sum(weights)) for w in weights]
    parts[-1] += total - sum(parts)
    return parts


def months(start, count):
    y, m = start.year, start.month
    for _ in range(count):
        yield y, m
        m += 1
        if m == 13:
            y, m = y + 1, 1


COMPANIES = [
    {
        "file": "statement-1c-pekarnya-voshod.txt", "scenario": "Сезонная просадка летом; при −20% поступлений в стресс-тесте возникает кассовый разрыв.",
        "name": "ООО «Пекарня Восход»", "inn": "7701234567", "kpp": "770101001",
        "accounts": ["40702810100000017001", "40702810100000017002"], "start": date(2025, 10, 1), "months": 12,
        "revenue": 18_000_000, "expenses": 12_600_000, "loan_monthly": 45_000, "owner_monthly": 450_000,
        "closing": 150_000, "rent": 120_000, "salary_share": 0.34, "tax_share": 0.12, "other_share": 0.03,
        # Летом продажи хлеба падают: июнь–август ниже среднего.
        "season": [1.05, 1.05, 1.12, 1.02, 1.0, 1.02, 1.0, 1.0, 0.92, 0.88, 0.9, 1.04],
        "customers": [("ООО «Хлебный двор»", 0.24), ("ООО «Продукты у дома»", 0.21), ("ИП Морозова Е. А.", 0.17),
                      ("ООО «Кофейня на углу»", 0.15), ("ООО «Столовая №5»", 0.13), ("ИП Лебедев К. С.", 0.10)],
        "supplier": "ООО «Мельник»", "second_account_share": 0.3, "refund": 18_000,
    },
    {
        "file": "statement-1c-grin-logistik.txt", "scenario": "Ровный поток поступлений без сезонности и крупного клиента.",
        "name": "ООО «Грин Логистик»", "inn": "7715432109", "kpp": "771501001",
        "accounts": ["40702810300000027001"], "start": date(2025, 10, 1), "months": 12,
        "revenue": 60_000_000, "expenses": 50_000_000, "loan_monthly": 0, "owner_monthly": 750_000,
        "closing": 2_500_000, "rent": 380_000, "salary_share": 0.40, "tax_share": 0.13, "other_share": 0.04,
        "season": [1.0] * 12,
        "customers": [("ООО «СеверТорг»", 0.14), ("ООО «Маркет-Опт»", 0.13), ("ООО «ЮгДистрибуция»", 0.12), ("ООО «Фермер Плюс»", 0.11),
                      ("ООО «ТД Волга»", 0.11), ("ООО «Регион-Снаб»", 0.10), ("ООО «Город Еды»", 0.10), ("ООО «Альфа-Склад»", 0.10),
                      ("ИП Соколов В. В.", 0.09)],
        "supplier": "ООО «ТопливоЦентр»", "second_account_share": 0, "refund": 0,
    },
    {
        "file": "statement-1c-tehsnab.txt", "scenario": "Один покупатель даёт около 60% поступлений — сигнал концентрации.",
        "name": "ООО «ТехСнаб»", "inn": "6658123450", "kpp": "665801001",
        "accounts": ["40702810500000037001"], "start": date(2025, 10, 1), "months": 12,
        "revenue": 120_000_000, "expenses": 96_000_000, "loan_monthly": 400_000, "owner_monthly": 1_400_000,
        "closing": 5_400_000, "rent": 650_000, "salary_share": 0.28, "tax_share": 0.11, "other_share": 0.03,
        "season": [1.0, 0.98, 1.06, 0.92, 0.96, 1.0, 1.02, 1.0, 0.98, 1.02, 1.0, 1.06],
        "customers": [("АО «УралМашСтрой»", 0.60), ("ООО «Металлоконструкции»", 0.14), ("ООО «СтанкоПром»", 0.11),
                      ("ООО «Инжиниринг-М»", 0.09), ("ИП Гусев А. Н.", 0.06)],
        "supplier": "ООО «Сталь-Ресурс»", "second_account_share": 0, "refund": 0,
    },
    {
        "file": "statement-1c-start-plyus.txt", "scenario": "История всего 2 месяца: показатели за 12 месяцев честно не рассчитываются.",
        "name": "ООО «Старт Плюс»", "inn": "7725987650", "kpp": "772501001",
        "accounts": ["40702810700000047001"], "start": date(2026, 8, 1), "months": 2,
        # Анкетные 6 000 000 / 5 000 000 за год — в выписке только два месяца работы.
        "revenue": 1_000_000, "expenses": 834_000, "loan_monthly": 0, "owner_monthly": 0,
        "closing": 266_000, "rent": 45_000, "salary_share": 0.30, "tax_share": 0.10, "other_share": 0.04,
        "season": [0.9, 1.1],
        "customers": [("ООО «Маркетплейс-Демо»", 0.7), ("ИП Ким Д. В.", 0.3)],
        "supplier": "ООО «Опт-Поставка»", "second_account_share": 0, "refund": 0,
    },
]

BANKS = [("АО «Банк Вымышленный»", "044525901", "30101810400000000901"),
         ("ПАО «Условный банк»", "044525902", "30101810400000000902"),
         ("АО «Тестовый Кредит»", "044525903", "30101810400000000903")]


class Statement:
    def __init__(self, c):
        self.c, self.docs, self.n = c, [], 0
        self.rng = random.Random(c["inn"])
        self.inn_seq = 0

    def counterparty(self, name):
        """Стабильные вымышленные реквизиты контрагента по имени."""
        h = sum(ord(ch) * (i + 1) for i, ch in enumerate(name))
        inn = f"77{h % 10**8:08d}"
        account = f"40702810{h % 10**12:012d}"
        return {"name": name, "inn": inn, "kpp": "770001001", "account": account, "bank": BANKS[h % len(BANKS)]}

    def ours(self, account):
        return {"name": self.c["name"], "inn": self.c["inn"], "kpp": self.c["kpp"], "account": account, "bank": BANKS[0]}

    def add(self, day, amount, payer, receiver, purpose, incoming, category):
        self.n += 1
        self.docs.append({"n": self.n, "date": day, "amount": amount, "payer": payer, "receiver": receiver,
                          "purpose": purpose, "incoming": incoming, "category": category})

    def build(self):
        c, rng = self.c, self.rng
        main = c["accounts"][0]
        second = c["accounts"][1] if len(c["accounts"]) > 1 else None
        periods = list(months(c["start"], c["months"]))
        revenue_m = shares(c["revenue"], c["season"])
        rent_total = c["rent"] * c["months"]
        salary_total = round(c["expenses"] * c["salary_share"])
        tax_total = round(c["expenses"] * c["tax_share"])
        other_total = round(c["expenses"] * c["other_share"])
        purchases_total = c["expenses"] - rent_total - salary_total - tax_total - other_total
        assert purchases_total > 0
        # Закупки следуют за продажами, остальное — ровно по месяцам.
        purchases_m = shares(purchases_total, c["season"])
        salary_m = shares(salary_total, [1] * c["months"])
        tax_m = shares(tax_total, [1] * c["months"])
        other_m = shares(other_total, [1] * c["months"])
        customers = [(self.counterparty(n), w) for n, w in c["customers"]]
        supplier = self.counterparty(c["supplier"])
        landlord = self.counterparty("ИП Арендодатель Н. Н.")
        staff = self.counterparty("Сотрудники по реестру")
        fns = {"name": "Казначейство России (ФНС России)", "inn": "7727406020", "kpp": "770801001", "account": "03100643000000018500", "bank": BANKS[1]}
        lender = self.counterparty("АО «Кредитный партнёр»")
        owner = self.counterparty("Собственник (физическое лицо)")
        telecom = self.counterparty("ООО «Связь-Сервис»")

        for i, (y, m) in enumerate(periods):
            last = calendar.monthrange(y, m)[1]
            label = f"{MONTH_NAMES[m - 1]} {y}"
            # Поступления: несколько оплат каждого покупателя в месяц, даты 3–28.
            for cp, w in customers:
                total = round(revenue_m[i] * w)
                parts = shares(total, [rng.uniform(0.8, 1.2) for _ in range(3)])
                for k, amount in enumerate(parts):
                    day = date(y, m, min(last, 3 + k * 9 + rng.randint(0, 4)))
                    account = second if second and k == 2 and c["second_account_share"] else main
                    self.add(day, amount, cp, self.ours(account), f"Оплата по договору поставки за {label}, в т.ч. НДС 20%", True, "revenue")
            # Выравниваем округление до точной выручки месяца.
            got = sum(d["amount"] for d in self.docs if d["category"] == "revenue" and d["date"].month == m and d["date"].year == y)
            self.docs[-1]["amount"] += revenue_m[i] - got
            if second:
                moved = sum(d["amount"] for d in self.docs if d["category"] == "revenue" and d["receiver"]["account"] == second
                            and d["date"].month == m and d["date"].year == y)
                self.add(date(y, m, last), moved, self.ours(second), self.ours(main), "Перевод собственных средств между своими счетами", False, "own_transfer")
            self.add(date(y, m, 5), round(salary_m[i] * 0.4), self.ours(main), staff, f"Аванс по заработной плате за {label}", False, "salary")
            self.add(date(y, m, 20), salary_m[i] - round(salary_m[i] * 0.4), self.ours(main), staff, f"Заработная плата за {label} по реестру", False, "salary")
            self.add(date(y, m, 12), c["rent"], self.ours(main), landlord, f"Аренда помещения за {label}, без НДС", False, "rent")
            for k, amount in enumerate(shares(purchases_m[i], [1.0, 1.1, 0.9])):
                self.add(date(y, m, 6 + k * 8), amount, self.ours(main), supplier, f"Оплата поставщику за сырьё и материалы, в т.ч. НДС 20%", False, "purchases")
            self.add(date(y, m, 28), tax_m[i], self.ours(main), fns, "Единый налоговый платёж", False, "tax")
            self.add(date(y, m, 15), other_m[i], self.ours(main), telecom, f"Оплата услуг связи и интернета за {label}", False, "other_expense")
            if c["loan_monthly"]:
                self.add(date(y, m, 25), c["loan_monthly"], self.ours(main), lender, "Погашение кредита и процентов по кредитному договору №КД-17/2024", False, "loan_payment")
            if c["owner_monthly"]:
                self.add(date(y, m, last), c["owner_monthly"], self.ours(main), owner, "Выплата дивидендов учредителю", False, "owner_withdrawal")
        if c["refund"]:
            y, m = periods[2]
            cp = customers[0][0]
            # Возврат покупателю — неоперационный: в расходы не входит.
            self.add(date(y, m, 16), c["refund"], self.ours(main), cp, "Возврат излишне уплаченных средств по договору поставки", False, "refund")
        self.docs.sort(key=lambda d: (d["date"], d["n"]))

    def text(self):
        c = self.c
        start = c["start"]
        y, m = list(months(start, c["months"]))[-1]
        end = date(y, m, calendar.monthrange(y, m)[1])
        f = lambda d: d.strftime("%d.%m.%Y")
        money = lambda v: f"{v:.2f}"
        net = {a: 0 for a in c["accounts"]}
        totals = {a: [0, 0] for a in c["accounts"]}
        for d in self.docs:
            if d["receiver"]["inn"] == c["inn"] and d["receiver"]["account"] in net:
                net[d["receiver"]["account"]] += d["amount"]; totals[d["receiver"]["account"]][0] += d["amount"]
            if d["payer"]["inn"] == c["inn"] and d["payer"]["account"] in net:
                net[d["payer"]["account"]] -= d["amount"]; totals[d["payer"]["account"]][1] += d["amount"]
        # Конечный остаток основного счёта задан сценарием, второй счёт к концу месяца обнуляется переводом.
        closing = {a: (c["closing"] if a == c["accounts"][0] else 0) for a in c["accounts"]}
        opening = {a: closing[a] - net[a] for a in c["accounts"]}
        assert all(v >= 0 for v in opening.values()), opening
        lines = ["1CClientBankExchange", "ВерсияФормата=1.03", "Кодировка=Windows", "Отправитель=Бухгалтерия",
                 f"Получатель={BANKS[0][0]}", f"ДатаСоздания={f(CREATED)}", "ВремяСоздания=09:30:00",
                 f"ДатаНачала={f(start)}", f"ДатаКонца={f(end)}"]
        lines += [f"РасчСчет={a}" for a in c["accounts"]]
        lines += ["Документ=Платежное поручение"]
        for a in c["accounts"]:
            lines += ["СекцияРасчСчет", f"ДатаНачала={f(start)}", f"ДатаКонца={f(end)}", f"РасчСчет={a}",
                      f"НачальныйОстаток={money(opening[a])}", f"ВсегоПоступило={money(totals[a][0])}",
                      f"ВсегоСписано={money(totals[a][1])}", f"КонечныйОстаток={money(closing[a])}", "КонецРасчСчет"]
        for d in self.docs:
            p, r = d["payer"], d["receiver"]
            lines += ["СекцияДокумент=Платежное поручение", f"Номер={d['n']}", f"Дата={f(d['date'])}", f"Сумма={money(d['amount'])}",
                      f"ПлательщикСчет={p['account']}", f"Плательщик=ИНН {p['inn']} {p['name']}", f"ПлательщикИНН={p['inn']}",
                      f"ПлательщикКПП={p['kpp']}", f"Плательщик1={p['name']}", f"ПлательщикРасчСчет={p['account']}",
                      f"ПлательщикБанк1={p['bank'][0]}", f"ПлательщикБИК={p['bank'][1]}", f"ПлательщикКорсчет={p['bank'][2]}",
                      f"ПолучательСчет={r['account']}", f"Получатель=ИНН {r['inn']} {r['name']}", f"ПолучательИНН={r['inn']}",
                      f"ПолучательКПП={r['kpp']}", f"Получатель1={r['name']}", f"ПолучательРасчСчет={r['account']}",
                      f"ПолучательБанк1={r['bank'][0]}", f"ПолучательБИК={r['bank'][1]}", f"ПолучательКорсчет={r['bank'][2]}",
                      "ВидОплаты=01", "Очередность=5",
                      (f"ДатаПоступило={f(d['date'])}" if d["incoming"] else f"ДатаСписано={f(d['date'])}"),
                      f"НазначениеПлатежа={d['purpose']}", "КонецДокумента"]
        lines.append("КонецФайла")
        return "\r\n".join(lines) + "\r\n", start, end, sum(closing.values())

    def expected(self, start, end, closing):
        c = self.c
        cats = {}
        for d in self.docs:
            cats[d["category"]] = cats.get(d["category"], 0) + d["amount"]
        full = c["months"] == 12
        loan_total = cats.get("loan_payment", 0)
        return {
            "company": c["name"], "inn": c["inn"], "scenario": c["scenario"],
            "periodFrom": start.isoformat(), "periodTo": end.isoformat(), "accounts": len(c["accounts"]),
            "revenue": cats.get("revenue", 0) if full else None,
            "expenses": sum(cats.get(k, 0) for k in ("tax", "salary", "rent", "purchases", "other_expense")) if full else None,
            "paymentsPerMonth": round(loan_total / 12) if full else None,
            "closingBalance": closing, "categories": dict(sorted(cats.items())), "operations": len(self.docs),
        }


def main():
    result = {}
    for c in COMPANIES:
        s = Statement(c)
        s.build()
        text, start, end, closing = s.text()
        (OUT / c["file"]).write_bytes(text.encode("cp1251"))
        # Те же обороты — для заглушки «Обороты по счёту в Альфа-Банке» (встроенный ресурс backend, по ИНН).
        (TURNOVER / f"{c['inn']}.txt").write_bytes(text.encode("cp1251"))
        result[c["file"]] = s.expected(start, end, closing)
    path = OUT / "expected-values.json"
    expected = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    expected.pop("statement-1c.txt", None)
    expected["statements1c"] = result
    path.write_text(json.dumps(expected, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for name, e in result.items():
        print(name, e["revenue"], e["expenses"], e["paymentsPerMonth"], e["operations"])


if __name__ == "__main__":
    main()
