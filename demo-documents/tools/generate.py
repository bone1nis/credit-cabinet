"""Генератор синтетических демо-документов. Все реквизиты вымышлены.

Запуск (из папки demo-documents):
  python3 -m venv .venv && .venv/bin/pip install reportlab pypdf matplotlib
  .venv/bin/python tools/generate.py
Нужны reportlab (BSD), pypdf (BSD) и шрифт DejaVu Sans (берётся из matplotlib; свободная лицензия, поддерживает кириллицу).
Шрифт и библиотеки в репозиторий не входят; PDF встраивают подмножество шрифта.
"""
import json
import pathlib

import matplotlib
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

OUT = pathlib.Path(__file__).resolve().parent.parent
FONTS = pathlib.Path(matplotlib.get_data_path()) / "fonts" / "ttf"
pdfmetrics.registerFont(TTFont("DV", str(FONTS / "DejaVuSans.ttf")))
pdfmetrics.registerFont(TTFont("DV-B", str(FONTS / "DejaVuSans-Bold.ttf")))

BANNER = "СИНТЕТИЧЕСКИЙ ДЕМО-ДОКУМЕНТ · вымышленные данные · не является банковской выпиской или юридическим документом"
H1 = ParagraphStyle("h1", fontName="DV-B", fontSize=14, leading=18, spaceAfter=6)
P = ParagraphStyle("p", fontName="DV", fontSize=9, leading=12.5)
SMALL = ParagraphStyle("s", fontName="DV", fontSize=7.5, leading=10, textColor=colors.HexColor("#8a1c1c"))

COMPANY = "ООО «Пекарня Восход»"
INN = "7701234567"
KPP = "770101001"
ACCOUNT = "40702810000000000001 (вымышленный)"
BANK = "Демо-банк (вымышленный), БИК 044500000"
MONTHS = ["октябрь 2025", "ноябрь 2025", "декабрь 2025", "январь 2026", "февраль 2026", "март 2026",
          "апрель 2026", "май 2026", "июнь 2026", "июль 2026", "август 2026", "сентябрь 2026"]
LAST_DAY = [31, 30, 31, 31, 28, 31, 30, 31, 30, 31, 31, 30]
MON_NUM = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9]
YEARS = [2025] * 3 + [2026] * 9

REVENUE = 18_000_000        # поступления от покупателей за 12 месяцев
EXPENSES = 12_600_000       # операционные расходы за 12 месяцев
LOAN_MONTHLY = 45_000       # платёж по кредиту в месяц
OWNER_MONTHLY = 300_000     # выплаты собственнику (не расходы)
OPENING = 650_000
DEBT_OPEN, DEBT_CLOSE = 1_340_000, 800_000
RENT = 120_000

money = lambda v: f"{v:,.2f}".replace(",", " ").replace(".", ",")
rub = lambda v: money(v) + " ₽"


def split_even(total, parts, weights=None):
    weights = weights or [1] * parts
    vals = [round(total * w / sum(weights)) for w in weights]
    vals[-1] += total - sum(vals)
    return vals


receipts_m = split_even(REVENUE, 12, [9, 9.4, 10.4, 8.7, 9, 9.7, 10, 10.4, 10.7, 9.7, 10, 9.7])
expense_m = split_even(EXPENSES, 12, [1] * 12)
net_m = [r - e - LOAN_MONTHLY - OWNER_MONTHLY for r, e in zip(receipts_m, expense_m)]
CLOSING = OPENING + sum(net_m)
assert sum(receipts_m) == REVENUE and sum(expense_m) == EXPENSES


def doc(name, title, story):
    def footer(canvas, d):
        canvas.saveState()
        canvas.setFont("DV", 6.5)
        canvas.setFillColor(colors.HexColor("#8a1c1c"))
        canvas.drawString(15 * mm, 9 * mm, BANNER)
        canvas.drawRightString(195 * mm, 9 * mm, f"стр. {d.page}")
        canvas.restoreState()

    d = SimpleDocTemplate(str(OUT / name), pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm, topMargin=14 * mm,
                          bottomMargin=16 * mm, title=title, author="Синтетические данные для демонстрации",
                          subject="Синтетический демо-документ")
    d.build([Paragraph(BANNER, SMALL), Spacer(1, 4)] + story, onFirstPage=footer, onLaterPages=footer)


def table(rows, widths, header=True, align_right_from=1):
    t = Table(rows, colWidths=[w * mm for w in widths], repeatRows=1 if header else 0)
    style = [("FONT", (0, 0), (-1, -1), "DV", 8), ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#bbbbbb")),
             ("VALIGN", (0, 0), (-1, -1), "TOP"), ("ALIGN", (align_right_from, 0), (-1, -1), "RIGHT")]
    if header:
        style += [("FONT", (0, 0), (-1, 0), "DV-B", 8), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eeeeee"))]
    t.setStyle(TableStyle(style))
    return t


def p(text):
    return Paragraph(text, P)


# ---------------- Выписка ----------------
def statement():
    s = [Paragraph("Выписка по расчётному счёту", H1),
         p(f"Клиент: <b>{COMPANY}</b>, ИНН {INN}, КПП {KPP}<br/>Счёт: {ACCOUNT}<br/>{BANK}<br/>"
           "Период: <b>с 01.10.2025 по 30.09.2026</b> (12 месяцев). Валюта: российские рубли, суммы указаны в рублях."),
         Spacer(1, 8), Paragraph("Итоги за период", H1)]
    summary = [["Показатель", "Сумма, ₽"],
               ["Входящий остаток на 01.10.2025", money(OPENING)],
               ["Поступления от покупателей за 12 месяцев (выручка)", money(REVENUE)],
               ["Операционные расходы за 12 месяцев (зарплата, аренда, сырьё, налоги)", money(EXPENSES)],
               ["Платежи по кредиту (по 45 000 ₽ в месяц, 12 платежей)", money(LOAN_MONTHLY * 12)],
               ["Выплаты собственнику (не относятся к расходам)", money(OWNER_MONTHLY * 12)],
               ["Исходящий остаток на 30.09.2026", money(CLOSING)]]
    s += [table(summary, [130, 50]), Spacer(1, 6),
          p("Выручка = поступления от покупателей. Расходы = операционные списания без платежей по кредиту и выплат собственнику. "
            f"Ежемесячный платёж по кредиту: <b>{money(LOAN_MONTHLY)}</b> ₽."),
          Spacer(1, 8), Paragraph("Обороты по месяцам", H1)]
    rows = [["Месяц", "Поступления", "Расходы", "Кредит", "Собственнику"]]
    for i in range(12):
        rows.append([MONTHS[i], money(receipts_m[i]), money(expense_m[i]), money(LOAN_MONTHLY), money(OWNER_MONTHLY)])
    rows.append(["Итого", money(REVENUE), money(EXPENSES), money(LOAN_MONTHLY * 12), money(OWNER_MONTHLY * 12)])
    s += [table(rows, [40, 36, 36, 30, 36]), Spacer(1, 8), Paragraph("Операции", H1)]
    ops = [["Дата", "Назначение", "Дебет", "Кредит"]]
    for i in range(12):
        d, m, y = LAST_DAY[i], MON_NUM[i], YEARS[i]
        pay_a, pay_b = split_even(receipts_m[i], 2, [6, 4])
        rest = split_even(expense_m[i] - RENT, 3, [5, 3, 1.6])
        parts = [rest[0], RENT, rest[1], rest[2]]
        ops += [[f"05.{m:02d}.{y}", f"Оплата от покупателей по договорам поставки ({MONTHS[i]}), часть 1", "", money(pay_a)],
                [f"18.{m:02d}.{y}", f"Оплата от покупателей по договорам поставки ({MONTHS[i]}), часть 2", "", money(pay_b)],
                [f"10.{m:02d}.{y}", "Заработная плата и взносы", money(parts[0]), ""],
                [f"12.{m:02d}.{y}", "Аренда помещения, договор №А-2025/14", money(parts[1]), ""],
                [f"15.{m:02d}.{y}", "Закупка сырья и упаковки", money(parts[2]), ""],
                [f"{min(25, d)}.{m:02d}.{y}", "Налоги и страховые взносы", money(parts[3]), ""],
                [f"20.{m:02d}.{y}", "Погашение кредита по графику (договор №КД-17/2024)", money(LOAN_MONTHLY), ""],
                [f"{d:02d}.{m:02d}.{y}", "Перевод собственнику (не расход)", money(OWNER_MONTHLY), ""]]
    s.append(table(ops, [20, 100, 30, 30], align_right_from=2))
    doc("statement.pdf", "Синтетическая выписка по расчётному счёту", s)


# ---------------- Счёт / КП ----------------
def invoice():
    items = [["№", "Наименование", "Кол-во", "Цена, ₽", "Сумма, ₽"],
             ["1", "Печь ротационная электрическая, 18 противней", "1", money(3_100_000), money(3_100_000)],
             ["2", "Тестомес спиральный, дежа 80 л", "1", money(1_400_000), money(1_400_000)]]
    s = [Paragraph("Коммерческое предложение и счёт на оплату №КП-2026/118", H1),
         p("Дата: 12.10.2026. Действительно до 12.11.2026.<br/>Поставщик: <b>ООО «ТехноПекарь-Демо»</b> (вымышленная организация), ИНН 7700000019.<br/>"
           f"Покупатель: <b>{COMPANY}</b>, ИНН {INN}."),
         Spacer(1, 8), table(items, [10, 90, 18, 30, 32], align_right_from=2), Spacer(1, 6),
         table([["Итого к оплате", money(4_500_000)], ["В том числе НДС 20%", money(750_000)]], [138, 42], header=False),
         Spacer(1, 6), p("Условия: поставка в течение 30 дней, пусконаладка включена. Назначение платежа: оплата оборудования по счёту №КП-2026/118.")]
    doc("invoice.pdf", "Синтетическое коммерческое предложение на оборудование", s)


# ---------------- Отчётность ----------------
def reports():
    pl = [["Отчёт о финансовых результатах за 2025 год", "Сумма, ₽"], ["Выручка", money(16_400_000)],
          ["Себестоимость продаж", money(-11_900_000)], ["Коммерческие и управленческие расходы", money(-2_650_000)],
          ["Проценты к уплате", money(-120_000)], ["Налог на прибыль/УСН", money(-340_000)], ["Чистая прибыль", money(1_390_000)]]
    assert 16_400_000 - 11_900_000 - 2_650_000 - 120_000 - 340_000 == 1_390_000
    bs = [["Бухгалтерский баланс на 31.12.2025", "Сумма, ₽"], ["Основные средства", money(3_200_000)], ["Запасы", money(1_150_000)],
          ["Дебиторская задолженность", money(900_000)], ["Денежные средства", money(650_000)], ["АКТИВ", money(5_900_000)],
          ["Капитал и резервы", money(2_700_000)], ["Долгосрочные кредиты и займы", money(800_000)],
          ["Кредиторская задолженность", money(1_500_000)], ["Прочие обязательства", money(900_000)], ["ПАССИВ", money(5_900_000)]]
    assert 3_200_000 + 1_150_000 + 900_000 + 650_000 == 5_900_000 == 2_700_000 + 800_000 + 1_500_000 + 900_000
    s = [Paragraph("Упрощённая бухгалтерская отчётность за 2025 год", H1), p(f"{COMPANY}, ИНН {INN}. Единицы: рубли."),
         Spacer(1, 8), table(bs, [130, 50]), Spacer(1, 10), table(pl, [130, 50])]
    doc("reports.pdf", "Синтетическая бухгалтерская отчётность", s)


# ---------------- Аренда ----------------
def lease():
    s = [Paragraph("Договор аренды нежилого помещения №А-2025/14", H1),
         p("Дата: 01.01.2025. Арендодатель: <b>ИП Демонстрационный Д. Д.</b> (вымышленное лицо). "
           f"Арендатор: <b>{COMPANY}</b>, ИНН {INN}."),
         Spacer(1, 6),
         p("1. Предмет: нежилое помещение площадью 140 м² по вымышленному адресу: г. Москва, ул. Примерная, д. 1.<br/>"
           f"2. Срок аренды: с 01.01.2025 по 31.12.2027.<br/>3. Арендная плата: <b>{money(RENT)} ₽ в месяц</b>, вносится до 12 числа каждого месяца.<br/>"
           "4. Помещение используется под пекарню и производство хлебобулочных изделий.<br/>"
           "5. Договор носит демонстрационный характер, подписи условные."), Spacer(1, 10),
         table([["Арендодатель", "Арендатор"], ["ИП Демонстрационный Д. Д. (условная подпись)", f"{COMPANY} (условная подпись)"]], [90, 90], align_right_from=9)]
    doc("lease.pdf", "Синтетический договор аренды", s)


# ---------------- ОСВ ----------------
def osv():
    rows = [["Счёт", "Сальдо Дт на 01.10.2025", "Оборот Дт", "Оборот Кт", "Сальдо Дт на 30.09.2026"],
            ["51 Расчётные счета", money(OPENING), money(REVENUE), money(EXPENSES + LOAN_MONTHLY * 12 + OWNER_MONTHLY * 12), money(CLOSING)]]
    rows2 = [["Счёт", "Сальдо Кт на 01.10.2025", "Оборот Дт", "Оборот Кт", "Сальдо Кт на 30.09.2026"],
             ["67 Долгосрочные кредиты", money(DEBT_OPEN), money(DEBT_OPEN - DEBT_CLOSE), money(0), money(DEBT_CLOSE)]]
    s = [Paragraph("Оборотно-сальдовая ведомость за период 01.10.2025 — 30.09.2026", H1), p(f"{COMPANY}, ИНН {INN}. Единицы: рубли. Показаны счета, связанные с заявкой."),
         Spacer(1, 8), table(rows, [38, 36, 30, 36, 36]), Spacer(1, 8), table(rows2, [38, 36, 30, 36, 36]), Spacer(1, 6),
         p(f"Поступления на счёт 51 за период равны выручке по выписке ({money(REVENUE)} ₽). По счёту 67 погашено {money(DEBT_OPEN - DEBT_CLOSE)} ₽ "
           f"(платежи по графику {money(LOAN_MONTHLY)} ₽ в месяц, включая проценты); остаток долга {money(DEBT_CLOSE)} ₽.")]
    doc("osv.pdf", "Синтетическая оборотно-сальдовая ведомость", s)


# ---------------- Выписка в формате обмена 1С (1CClientBankExchange) ----------------
def statement_1c():
    """Текстовый файл Windows-1251 по формату клиент-банка 1.02: читается встроенным парсером без ML."""
    L = ["1CClientBankExchange", "ВерсияФормата=1.02", "Кодировка=Windows", "Отправитель=Демо-банк (вымышленный)",
         "Получатель=" + COMPANY, "ДатаСоздания=01.10.2026", "ДатаНачала=01.10.2025", "ДатаКонца=30.09.2026",
         "РасчСчет=40702810000000000001",
         "СекцияРасчСчет", "ДатаНачала=01.10.2025", "ДатаКонца=30.09.2026", "РасчСчет=40702810000000000001",
         f"НачальныйОстаток={OPENING:.2f}", f"ВсегоПоступило={REVENUE:.2f}",
         f"ВсегоСписано={EXPENSES + LOAN_MONTHLY * 12 + OWNER_MONTHLY * 12:.2f}", f"КонечныйОстаток={CLOSING:.2f}", "КонецРасчСчет"]
    n = 0

    def doc(date, amount, payer, payer_inn, receiver, receiver_inn, payer_acc, receiver_acc, purpose, debit):
        nonlocal n
        n += 1
        L.extend(["СекцияДокумент=Платежное поручение", f"Номер={n}", f"Дата={date}", f"Сумма={amount:.2f}",
                  f"ПлательщикСчет={payer_acc}", f"ДатаСписано={date}" if debit else "", f"ПлательщикИНН={payer_inn}",
                  f"Плательщик1={payer}", f"ПолучательСчет={receiver_acc}", "" if debit else f"ДатаПоступило={date}",
                  f"ПолучательИНН={receiver_inn}", f"Получатель1={receiver}", f"НазначениеПлатежа={purpose}", "КонецДокумента"])

    ours = "40702810000000000001"
    for i in range(12):
        d, m, y = LAST_DAY[i], MON_NUM[i], YEARS[i]
        a, b = split_even(receipts_m[i], 2, [6, 4])
        rest = split_even(expense_m[i] - RENT, 3, [5, 3, 1.6])
        doc(f"05.{m:02d}.{y}", a, "ООО Покупатель-Один (вымышл.)", "7700000100", COMPANY, INN, "40702810000000000100", ours, f"Оплата по договору поставки {MONTHS[i]}", False)
        doc(f"18.{m:02d}.{y}", b, "ООО Покупатель-Два (вымышл.)", "7700000200", COMPANY, INN, "40702810000000000200", ours, f"Оплата по договору поставки {MONTHS[i]}", False)
        doc(f"10.{m:02d}.{y}", rest[0], COMPANY, INN, "Сотрудники (вымышл.)", "7700000300", ours, "40817810000000000300", "Заработная плата", True)
        doc(f"12.{m:02d}.{y}", RENT, COMPANY, INN, "ИП Демонстрационный Д. Д.", "7700000400", ours, "40802810000000000400", "Аренда помещения, договор №А-2025/14", True)
        doc(f"15.{m:02d}.{y}", rest[1], COMPANY, INN, "ООО Сырьё-Демо (вымышл.)", "7700000500", ours, "40702810000000000500", "Закупка сырья и упаковки", True)
        doc(f"25.{m:02d}.{y}", rest[2], COMPANY, INN, "Казначейство (вымышл.)", "7700000600", ours, "40101810000000000600", "Налоги и страховые взносы", True)
        doc(f"20.{m:02d}.{y}", LOAN_MONTHLY, COMPANY, INN, "Демо-банк (вымышл.)", "7700000700", ours, "40702810000000000700", "Погашение кредита по графику, кредитный договор №КД-17/2024", True)
        doc(f"{d:02d}.{m:02d}.{y}", OWNER_MONTHLY, COMPANY, INN, "Собственник (вымышл.)", "7700000800", ours, "40817810000000000800", "Выплата собственнику", True)
    L.append("КонецФайла")
    text = "\r\n".join(x for x in L if x) + "\r\n"
    (OUT / "statement-1c.txt").write_bytes(text.encode("cp1251"))


if __name__ == "__main__":
    for f in (statement, statement_1c, invoice, reports, lease, osv):
        f()
    expected = {
        "company": COMPANY, "inn": INN, "periodFrom": "2025-10-01", "periodTo": "2026-09-30", "units": "RUB",
        "statement.pdf": {"revenue": REVENUE, "expenses": EXPENSES, "paymentsPerMonth": LOAN_MONTHLY,
                          "openingBalance": OPENING, "closingBalance": CLOSING, "ownerWithdrawals": OWNER_MONTHLY * 12},
        "statement-1c.txt": {"revenue": REVENUE, "expenses": EXPENSES, "paymentsPerMonth": LOAN_MONTHLY, "source": "parser"},
        "invoice.pdf": {"total": 4_500_000, "vat": 750_000},
        "reports.pdf": {"revenue2025": 16_400_000, "netProfit2025": 1_390_000, "assets": 5_900_000},
        "lease.pdf": {"rentPerMonth": RENT, "from": "2025-01-01", "to": "2027-12-31"},
        "osv.pdf": {"loanDebtClosing": DEBT_CLOSE, "account51Closing": CLOSING},
    }
    (OUT / "expected-values.json").write_text(json.dumps(expected, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
