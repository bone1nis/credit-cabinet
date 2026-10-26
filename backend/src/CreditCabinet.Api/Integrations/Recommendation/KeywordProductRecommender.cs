namespace CreditCabinet.Api.Integrations.Recommendation;

/// <summary>
/// Детерминированная заглушка подбора по ключевым словам (источник «stub»). Не модель: это запасной путь, когда ИИ выключен
/// или недоступен. Слова — основы без окончаний, поиск по подстроке в нижнем регистре.
/// </summary>
public sealed class KeywordProductRecommender : IProductRecommender
{
    private sealed record Rule(string ProductCode, double Confidence, string Reason, string[] Words);

    // Порядок — приоритет при равенстве совпадений: оборудование, оборотные средства, экспресс.
    private static readonly Rule[] Rules =
    [
        new("equipment", 0.86, "Цель — покупка оборудования или транспорта для бизнеса",
        [
            "оборудован", "печь", "печи", "станок", "станки", "техник", "линия", "линию", "автомобил", "машин", "авто ", "авто,", "грузовик",
            "грузов", "транспорт", "фургон", "газел", "трактор", "погрузчик", "экскаватор", "спецтехник", "прицеп", "холодильник",
            "кассов", "компьютер", "ноутбук", "принтер", "инструмент", "агрегат", "установк", "комбайн", "ремонт", "модернизац",
            "реконструкц", "3d", "лазер", "дрон", "станц",
        ]),
        new("working", 0.8, "Цель — закупка и текущая работа с поставщиками",
        [
            "сырь", "товар", "разрыв", "поставщик", "оборот", "закупк", "пополн", "запас", "склад", "материал", "продукт", "ингредиент",
            "предоплат", "отсрочк", "сезон", "расчёт с постав", "расчет с постав", "ассортимент",
        ]),
        new("express", 0.7, "Цель — срочные текущие расходы",
        [
            "срочн", "быстр", "текущ", "расход", "налог", "аренд", "зарплат", "коммунал", "реклам", "маркетинг", "непредвид",
        ]),
    ];

    public Task<ProductRecommendation> RecommendAsync(string purposeText, CancellationToken ct) => Task.FromResult(Recommend(purposeText));

    public static ProductRecommendation Recommend(string purposeText)
    {
        // Пробел в конце позволяет ловить короткое слово «авто» в конце фразы, не срабатывая на «автоматизация».
        var text = " " + purposeText.ToLowerInvariant().Replace('ё', 'е') + " ";
        Rule? best = null;
        var bestHits = 0;
        foreach (var rule in Rules)
        {
            var hits = rule.Words.Count(w => text.Contains(w.Replace('ё', 'е')));
            if (hits > bestHits) { best = rule; bestHits = hits; }
        }
        return best is null
            ? new("express", 0.4, "Цель не определена — предлагаем универсальный экспресс-кредит", "stub")
            : new(best.ProductCode, best.Confidence, best.Reason, "stub");
    }
}
