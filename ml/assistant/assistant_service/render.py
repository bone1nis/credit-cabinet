"""Only this renderer can author user-facing output; model prose is never used."""

DISCLAIMER = ("Банковские проверки в прототипе демонстрационные. Краш-тест оценивает денежный поток, "
              "а не вероятность одобрения. Выбор варианта ещё не означает принятия предложения.")
SIGNALS = {
    "income_drop": "Обнаружено снижение поступлений. Сверьте период с договорами и сроками оплат.",
    "expense_growth": "Обнаружен рост расходов. Проверьте операции и причины изменения затрат.",
    "client_concentration": "Заметна концентрация поступлений на одном источнике. Проверьте сценарий задержки его оплаты.",
    "large_transaction": "Найдена необычно крупная операция. Уточните её назначение; сигнал не доказывает мошенничество.",
}
QUALITY = {"low": "низкая", "medium": "средняя", "high": "высокая"}


def money(value):
    return f"{value:,.2f}".replace(",", " ").replace(".", ",") + " ₽"


def render(context, intent):
    lines, citations = [], []
    flow, diagnosis = context.get("cashflow"), context.get("diagnosis")
    ready = bool(flow and flow["status"] == "ok")
    requires_human = False

    def fact(path, value):
        if not any(c["path"] == path for c in citations):
            citations.append({"path": path, "value": value})
        return value

    def obstacles():
        nonlocal requires_human
        if diagnosis is None:
            lines.append("Причина банковского результата не передана. По прогнозу денежных потоков нельзя установить причину отказа.")
            requires_human = True
            return
        outcome = fact("diagnosis.outcome", diagnosis["outcome"])
        if not diagnosis["obstacles"]:
            lines.append("В переданном результате нет препятствий." if outcome == "approved" else
                         "Конкретные причины результата не переданы. Уточните их у сотрудника банка.")
            requires_human = outcome != "approved"
        for i, item in enumerate(diagnosis["obstacles"]):
            lines.append(fact(f"diagnosis.obstacles.{i}.explanation", item["explanation"]))
            # Always show every active obstacle and every ineffective change, not just one chosen by LLM.
            for j, text in enumerate(item["ineffective_changes"]):
                lines.append("Что не устранит препятствие: " + fact(f"diagnosis.obstacles.{i}.ineffective_changes.{j}", text))
            requires_human |= item["kind"] in ("stop_factor", "review_required")

    def cash_gap():
        if not ready:
            lines.append("Нет готового расчёта денежных потоков. Укажите исходные данные и запустите краш-тест.")
            return
        for label, name in (("База", "baseline"), ("Сценарий", "scenario")):
            metrics = flow[name]
            gap = fact(f"cashflow.{name}.cash_gap", metrics["cash_gap"])
            minimum = fact(f"cashflow.{name}.minimum_balance", metrics["minimum_balance"])
            line = f"{label}: минимальный остаток {money(minimum)}; расчётный дефицит {money(gap)}."
            if metrics["first_gap_date"]:
                line += " Первый отрицательный остаток: " + fact(f"cashflow.{name}.first_gap_date", metrics["first_gap_date"]) + "."
            lines.append(line)
        lines.append("Дефицит показывает нехватку денег при заданных допущениях. Нулевой дефицит не гарантирует отсутствие будущих проблем.")

    def payment():
        if not ready:
            lines.append("Сценарный платёж не рассчитан: сначала нужен результат краш-теста.")
            return
        for label, name in (("База", "baseline"), ("Сценарий", "scenario")):
            metrics = flow[name]
            value = fact(f"cashflow.{name}.loan_payment", metrics["loan_payment"])
            reserve = fact(f"cashflow.{name}.min_payment_reserve", metrics["min_payment_reserve"])
            lines.append(f"{label}: сценарный платёж {money(value)} в месяц.")
            if reserve is not None:
                lines.append(f"Минимальный месячный запас операционного потока после платежа: {money(reserve)}.")
                if reserve < 0:
                    lines.append("В худшем расчётном месяце операционного потока не хватает на платёж.")
            else:
                lines.append("Месячный запас не оценён: в расчёте нет полного прогнозного месяца.")
        lines.append("Сценарный платёж рассчитан без комиссий и не является тарифом или оффером банка.")

    def signals():
        if not flow or not flow["signals"]:
            lines.append("Сигналов в переданных данных нет. Это не подтверждение отсутствия финансового риска.")
        for i, item in enumerate(flow["signals"] if flow else []):
            fact(f"cashflow.signals.{i}.kind", item["kind"])
            fact(f"cashflow.signals.{i}.reliability", item["reliability"])
            lines.append(SIGNALS[item["kind"]] + f" Надёжность сигнала: {QUALITY[item['reliability']]}; это эвристика, не вероятность.")

    def compare():
        candidates = diagnosis["candidates"] if diagnosis else []
        if not candidates:
            lines.append("Проверенные кредитные альтернативы не переданы. Изменение суммы или срока в краш-тесте не делает вариант допустимым для банка.")
            return
        for i, item in enumerate(candidates):
            prefix = f"diagnosis.candidates.{i}"
            for key, value in item.items():
                fact(f"{prefix}.{key}", value)
            coverage = ("покрытие покупки не оценено" if item["purchase_shortfall"] is None else
                        f"недостаток на покупку {money(item['purchase_shortfall'])}")
            lines.append(f"Вариант {i + 1}: сумма {money(item['amount'])}, срок {item['term_months']} мес., "
                         f"платёж {money(item['monthly_payment'])} в месяц, общая стоимость {money(item['total_cost'])}; {coverage}.")
        lines.append("Варианты проверены правилами прототипа на этом снимке данных. Для оформления требуется актуальное предложение и его подтверждение.")

    def steps():
        found = False
        if diagnosis:
            obstacles()
            for i, item in enumerate(diagnosis["obstacles"]):
                for j, text in enumerate(item["actions"]):
                    lines.append("Следующее действие: " + fact(f"diagnosis.obstacles.{i}.actions.{j}", text))
                    found = True
            if diagnosis["candidates"]:
                compare()
                found = True
        if ready:
            cash_gap()
            lines.append("Проверьте сроки поступлений и расходов. Изменённый сценарий нужно рассчитать заново; кредитные условия требуют отдельной банковской проверки.")
            found = True
        if not found:
            lines.append("Подтверждённого следующего действия нет. Уточните данные или обратитесь к сотруднику банка.")

    if intent == "why":
        obstacles()
    elif intent == "cash_gap":
        cash_gap()
    elif intent == "payment":
        payment()
    elif intent == "signals":
        signals()
    elif intent == "compare":
        compare()
    elif intent == "next_steps":
        steps()
    elif intent == "change_terms":
        lines.append("Новые сумму и срок необходимо пересчитать в краш-тесте и отдельно проверить банковскими правилами. Сам чат условия не меняет.")
        if diagnosis:
            obstacles()
        compare()
    elif intent == "data_quality":
        if flow:
            mode = fact("cashflow.model_mode", flow["model_mode"])
            lines.append({"history_forecast": "Прогноз построен по истории операций.",
                          "aggregate_estimate": "Используется оценка по агрегатам; она не доказывает календарь будущих поступлений.",
                          "unavailable": "Для прогноза недостаточно данных."}[mode])
        else:
            lines.append("Результат краш-теста не передан.")
    elif intent == "overview":
        if diagnosis:
            obstacles()
        if flow:
            cash_gap()
        if not diagnosis and not flow:
            lines.append("Контекст заявки или краш-теста не передан. Без него нельзя объяснить конкретный результат.")
    else:
        lines.append("Могу объяснить переданные причины результата, проверенные варианты и показатели краш-теста. "
                     "Для других вопросов обратитесь к сотруднику банка.")
        requires_human = True
    origin = fact("data_origin", context["data_origin"])
    warnings = ["Синтетические демонстрационные данные." if origin == "synthetic" else
                "Данные предоставлены пользователем; их достоверность не подтверждена."]
    if flow:
        for i, warning in enumerate(flow["warnings"]):
            fact(f"cashflow.warnings.{i}", warning)
            warnings.append(warning)
    lines.append(DISCLAIMER)
    return {"answer": "\n\n".join(lines), "citations": citations, "warnings": warnings,
            "requires_human": requires_human,
            "suggested_questions": ["Что означает кассовый разрыв?", "Какой запас после платежа?",
                                    "Какие данные нужно уточнить?"]}
