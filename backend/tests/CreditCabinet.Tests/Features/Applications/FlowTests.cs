using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Files.Dtos;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Decisioning;
using CreditCabinet.Tests.Support;
using Microsoft.Extensions.DependencyInjection;

namespace CreditCabinet.Tests.Features.Applications;

public class FlowTests
{
    [Fact]
    public async Task Main_path_draft_submit_analyst_decision_client_accepts()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();

        var id = Guid.NewGuid();
        var draft = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(), 0, "d1")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.Draft, draft.Status);
        Assert.Equal(1, draft.Version);
        Assert.Equal("client", draft.Ownership);
        Assert.StartsWith("КЗ-2026-", draft.Number);

        // банк черновики не видит
        Assert.Empty(await (await analyst.GetAsync("/api/bank/applications")).ReadAsync<List<ApplicationDto>>());
        Assert.Equal(HttpStatusCode.NotFound, (await analyst.GetAsync($"/api/applications/{id}")).StatusCode);

        // отправка: проверка полноты → обогащение → скоринг → решение. Пекарня попадает в ручную проверку (оценка 64).
        var submitted = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/submit", null, draft.Version, "s1")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.ManualReview, submitted.Status);
        Assert.Equal(64, submitted.Scoring!.Score);
        Assert.True(submitted.Scoring.IsStub);
        Assert.Equal(
            [ApplicationStatus.Draft, ApplicationStatus.Submitted, ApplicationStatus.Completeness, ApplicationStatus.Enrichment,
             ApplicationStatus.Scoring, ApplicationStatus.Decision, ApplicationStatus.ManualReview],
            submitted.History.Select(h => h.To));
        Assert.NotNull(submitted.Enrichment!.Registry);
        Assert.Equal("stub", submitted.Enrichment.Source);
        Assert.Contains(submitted.DecisionTrace!, t => t.Contains("пограничная"));

        // аналитик видит заявку и готовит черновик ИИ (ассистент не подключён — черновик по правилам, с пометкой)
        var bank = await (await analyst.GetAsync("/api/bank/applications")).ReadAsync<List<ApplicationDto>>();
        Assert.Contains(bank, a => a.Id == id && a.Ownership == "other");
        var withDraft = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{id}/ai-draft")).ReadAsync<ApplicationDto>();
        Assert.Equal("rules", withDraft.AiDraft!.Source);
        Assert.Equal(DecisionKind.CounterOffer, withDraft.AiDraft.Recommendation);
        Assert.Equal(3_600_000, withDraft.AiDraft.Amount);
        Assert.Equal(submitted.Version, withDraft.Version); // черновик не ломает версию, на которой работает аналитик

        var decision = new DecisionRequest(DecisionKind.CounterOffer, withDraft.AiDraft.CommentForClient, 3_600_000, 48, OfferReason.Dti, null, null);
        var offered = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{id}/decision", decision, withDraft.Version, "dec1")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.CounterOffer, offered.Status);
        Assert.Equal(3_600_000, offered.Offer!.Amount);
        // Ставка и основание фиксируются в оффере вместе с версией политики.
        Assert.Equal(0.21, offered.Offer.Rate);
        Assert.Equal("demo-1", offered.Offer.PricingVersion);
        Assert.Equal("risk_borderline_zone", Assert.Single(offered.Offer.RateBasis!).Code);
        var read = await (await analyst.GetAsync($"/api/applications/{id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(0.19, read.Pricing!.BaseRate);
        Assert.Contains("Котова Мария, кредитный аналитик", offered.History.Last().Actor);

        // клиент видит предложение и принимает
        var seen = await (await client.GetAsync($"/api/applications/{id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.CounterOffer, seen.Status);
        var accepted = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/offer-response", new OfferResponseRequest(OfferAnswer.Accept), seen.Version, "acc1")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.Signing, accepted.Status);

        var issued = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/sign", null, accepted.Version, "sign1")).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.Issued, issued.Status);
    }

    [Fact]
    public async Task Same_idempotency_key_does_not_duplicate_submission_or_decision()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        var id = Guid.NewGuid();
        var draft = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(), 0, "k1")).ReadAsync<ApplicationDto>();
        // повтор создания черновика тем же ключом — тот же результат, а не вторая заявка
        var again = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(), 0, "k1")).ReadAsync<ApplicationDto>();
        Assert.Equal(draft.Version, again.Version);
        Assert.Single(await (await client.GetAsync("/api/client/applications")).ReadAsync<List<ApplicationDto>>());

        var first = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/submit", null, draft.Version, "k2")).ReadAsync<ApplicationDto>();
        var second = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/submit", null, draft.Version, "k2")).ReadAsync<ApplicationDto>();
        Assert.Equal(first.Version, second.Version);
        Assert.Single(second.History, h => h.To == ApplicationStatus.Submitted);

        var decision = new DecisionRequest(DecisionKind.Decline, "Нагрузка выше допустимой для этой суммы", null, null, null, null, [DeclineReason.Dti]);
        var one = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{id}/decision", decision, first.Version, "k3")).ReadAsync<ApplicationDto>();
        var two = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{id}/decision", decision, first.Version, "k3")).ReadAsync<ApplicationDto>();
        Assert.Equal(one.Version, two.Version);
        Assert.Single(two.History, h => h.To == ApplicationStatus.Declined);

        // новый ключ, но уже устаревшая версия — конфликт, а не второе решение
        var conflict = await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{id}/decision", decision, first.Version, "k4");
        Assert.Equal("version_conflict", (await conflict.ErrorAsync(409)).Code);
    }

    [Fact]
    public async Task Stale_version_and_missing_if_match_are_rejected()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var id = Guid.NewGuid();
        var draft = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(), 0)).ReadAsync<ApplicationDto>();

        var stale = await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(), 0);
        Assert.Equal("version_conflict", (await stale.ErrorAsync(409)).Code);

        var noHeader = await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/submit");
        Assert.Equal("precondition_required", (await noHeader.ErrorAsync(428)).Code);
        Assert.Equal(1, (await (await client.GetAsync($"/api/applications/{id}")).ReadAsync<ApplicationDto>()).Version);
    }

    [Fact]
    public async Task Incomplete_submission_is_rejected_with_field_errors_and_stays_a_draft()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var id = Guid.NewGuid();
        var draft = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(consent: false), 0)).ReadAsync<ApplicationDto>();
        var response = await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/submit", null, draft.Version);
        var error = await response.ErrorAsync(400);
        Assert.Equal("validation_failed", error.Code);
        Assert.Equal("Без согласия банк не сможет проверить кредитную историю", error.Fields!["consent"]);
        Assert.Equal(ApplicationStatus.Draft, (await (await client.GetAsync($"/api/applications/{id}")).ReadAsync<ApplicationDto>()).Status);
    }

    // B01: шаг «Финансы» сохраняет черновик с выпиской, загруженной для автозаполнения.
    // origin — часть публичного контракта (snake_case); иное написание отклоняется ещё при разборе тела.
    [Theory]
    [InlineData("statement_autofill", HttpStatusCode.OK)]
    [InlineData("statement-autofill", HttpStatusCode.BadRequest)]
    public async Task Draft_with_statement_autofill_attachment_uses_the_snake_case_wire_value(string origin, HttpStatusCode expected)
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var id = Guid.NewGuid();
        var request = Scenario.DraftOf() with { Step = 3, MaxStep = 3 };
        var json = JsonSerializer.Serialize(request, TestApp.Json).Replace("\"origin\":\"application\"", $"\"origin\":\"{origin}\"");
        Assert.Contains(origin, json);

        using var message = new HttpRequestMessage(HttpMethod.Put, $"/api/applications/{id}/draft")
        {
            Content = new StringContent(json, System.Text.Encoding.UTF8, "application/json"),
        };
        message.Headers.TryAddWithoutValidation("If-Match", "0");
        message.Headers.TryAddWithoutValidation("Idempotency-Key", "origin-" + origin);
        var response = await client.SendAsync(message);

        Assert.Equal(expected, response.StatusCode);
        if (expected != HttpStatusCode.OK) return;
        var saved = await response.ReadAsync<ApplicationDto>();
        Assert.Equal(AttachmentOrigin.StatementAutofill, saved.Documents["statement"].Origin);
    }

    [Fact]
    public async Task Missing_required_documents_send_the_application_to_need_docs_and_back()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var id = Guid.NewGuid();
        var request = Scenario.DraftOf() with { Documents = new() };
        var draft = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", request, 0)).ReadAsync<ApplicationDto>();
        var submitted = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/submit", null, draft.Version)).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.NeedDocs, submitted.Status);
        Assert.Equal([DocumentKey.Invoice, DocumentKey.Statement], submitted.DocumentRequest!.Documents);

        var docs = Scenario.DraftOf().Documents!;
        var back = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{id}/documents",
            new ProvideDocumentsRequest(docs), submitted.Version)).ReadAsync<ApplicationDto>();
        // после дозагрузки проверка полноты продолжается и доходит до решения
        Assert.Equal(ApplicationStatus.ManualReview, back.Status);
        Assert.Equal(AttachmentOrigin.Requested, back.Documents["invoice"].Origin);
    }

    [Fact]
    public async Task Analyst_request_for_documents_continues_the_same_application_with_real_upload()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        var submitted = await Scenario.SubmitAsync(client);

        var ask = new DecisionRequest(DecisionKind.RequestDocuments, "Нужен договор аренды цеха, чтобы проверить срок", null, null, null, [DocumentKey.Lease], null);
        var needDocs = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/decision", ask, submitted.Version)).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.NeedDocs, needDocs.Status);

        // настоящая загрузка файла
        var upload = new MultipartFormDataContent { { Pdf("%PDF-1.4 lease"), "file", "lease.pdf" } };
        var attachment = await (await client.PostAsync("/api/files", upload)).ReadAsync<AttachmentDto>();
        Assert.Equal("lease.pdf", attachment.Name);
        Assert.False(attachment.Demo);

        var docs = new Dictionary<string, AttachmentDto> { ["lease"] = attachment };
        var back = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/documents",
            new ProvideDocumentsRequest(docs), needDocs.Version)).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.ManualReview, back.Status);
        Assert.Equal(submitted.Form.Amount, back.Form.Amount);
        Assert.Equal(AttachmentOrigin.Requested, back.Documents["lease"].Origin);

        // аналитик скачивает файл по временной подписанной ссылке (без заголовка авторизации)
        var link = await (await analyst.GetAsync($"/api/files/{attachment.Id}/download-url")).ReadAsync<DownloadUrlResponse>();
        var anonymous = app.Factory.CreateClient();
        var file = await anonymous.GetAsync(new Uri(link.Url).PathAndQuery);
        Assert.Equal(HttpStatusCode.OK, file.StatusCode);
        Assert.StartsWith("%PDF", await file.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.Forbidden, (await anonymous.GetAsync($"/api/files/{attachment.Id}/content?token=bad")).StatusCode);
    }

    [Fact]
    public async Task Files_are_validated_by_extension_size_and_content()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();

        var heic = new MultipartFormDataContent { { Pdf("x"), "file", "scan.heic" } };
        var heicError = await (await client.PostAsync("/api/files", heic)).ErrorAsync(415);
        Assert.Contains("формат HEIC не поддерживается", heicError.Message);

        var fake = new MultipartFormDataContent { { Pdf("это не pdf"), "file", "fake.pdf" } };
        Assert.Equal("file_rejected", (await (await client.PostAsync("/api/files", fake)).ErrorAsync(415)).Code);

        var empty = new MultipartFormDataContent { { new ByteArrayContent([]), "file", "empty.pdf" } };
        Assert.Equal("file_rejected", (await (await client.PostAsync("/api/files", empty)).ErrorAsync(415)).Code);
    }

    [Fact]
    public async Task Draft_cannot_reference_someone_elses_file_or_unknown_document_types()
    {
        using var app = new TestApp();
        var owner = await app.LoginAsync(TestApp.OtherEmail, "other-demo");
        var client = await app.ClientAsync();
        var upload = new MultipartFormDataContent { { Pdf("%PDF-1.4 mine"), "file", "mine.pdf" } };
        var foreign = await (await owner.PostAsync("/api/files", upload)).ReadAsync<AttachmentDto>();

        var request = Scenario.DraftOf();
        request.Documents!["statement"] = foreign with { Demo = false };
        var error = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{Guid.NewGuid()}/draft", request, 0)).ErrorAsync(400);
        Assert.Equal("Файл не найден. Загрузите документ повторно.", error.Message);

        var unknown = Scenario.DraftOf();
        unknown.Documents!["passport"] = unknown.Documents["statement"];
        Assert.Equal(400, (int)(await client.SendAsync(HttpMethod.Put, $"/api/applications/{Guid.NewGuid()}/draft", unknown, 0)).StatusCode);
    }

    [Fact]
    public async Task Client_can_decline_the_offer_and_the_application_is_closed()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        var submitted = await Scenario.SubmitAsync(client);
        var offer = new DecisionRequest(DecisionKind.CounterOffer, "Меньше сумма и длиннее срок — так платёж посильнее", 3_600_000, 48, OfferReason.Dti, null, null);
        var offered = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/decision", offer, submitted.Version)).ReadAsync<ApplicationDto>();
        var closed = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/offer-response", new OfferResponseRequest(OfferAnswer.Decline), offered.Version)).ReadAsync<ApplicationDto>();
        Assert.Equal(ApplicationStatus.Closed, closed.Status);
        // повторный ответ невозможен
        var again = await client.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/offer-response", new OfferResponseRequest(OfferAnswer.Accept), closed.Version);
        Assert.Equal("invalid_status", (await again.ErrorAsync(409)).Code);
    }

    [Fact]
    public async Task Offer_expires_after_seven_days()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        var submitted = await Scenario.SubmitAsync(client);
        var offer = new DecisionRequest(DecisionKind.CounterOffer, "Предлагаем меньшую сумму с посильным платежом", 3_600_000, 48, OfferReason.Dti, null, null);
        var approved = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/decision", offer, submitted.Version)).ReadAsync<ApplicationDto>();
        app.Clock.Advance(TimeSpan.FromDays(8));
        var late = await client.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/offer-response", new OfferResponseRequest(OfferAnswer.Accept), approved.Version);
        Assert.Equal("offer_expired", (await late.ErrorAsync(422)).Code);
    }

    [Fact]
    public async Task Analyst_decision_is_validated_like_in_the_handoff()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var analyst = await app.AnalystAsync();
        var submitted = await Scenario.SubmitAsync(client);

        var bad = new DecisionRequest(DecisionKind.CounterOffer, "коротко", 5_000_000, 48, null, null, null);
        var error = await (await analyst.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/decision", bad, submitted.Version)).ErrorAsync(400);
        Assert.Contains("amount", error.Fields!.Keys);
        Assert.Contains("comment", error.Fields.Keys);
        Assert.Equal(ApplicationStatus.ManualReview, (await (await analyst.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>()).Status);
    }

    [Fact]
    public async Task What_if_recalculates_score_and_outcome_without_saving()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);

        var smaller = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/what-if", new WhatIfRequest(2_000_000, 24))).ReadAsync<WhatIfResponse>();
        Assert.NotNull(smaller.Scoring);
        Assert.Equal(78, smaller.Scoring.Score); // пример из ТЗ
        Assert.Equal(DecisionKind.Approve, smaller.Outlook);

        var requested = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/what-if", new WhatIfRequest(4_500_000, 36))).ReadAsync<WhatIfResponse>();
        Assert.NotNull(requested.Scoring);
        Assert.Equal(64, requested.Scoring.Score);
        Assert.True(requested.NeedsAnalyst);

        var outOfRange = await client.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/what-if", new WhatIfRequest(50_000_000, 36));
        Assert.Contains("amount", (await outOfRange.ErrorAsync(400)).Fields!.Keys);
        Assert.Equal(submitted.Version, (await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>()).Version);
    }

    [Fact]
    public async Task Advice_returns_limits_within_the_debt_load_threshold()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        var advice = await (await client.GetAsync($"/api/applications/{submitted.Id}/advice")).ReadAsync<AdviceResponse>();
        Assert.Equal("rules", advice.Source);
        Assert.NotEmpty(advice.Limits);
        Assert.All(advice.Limits, l => Assert.True(l.MaxAmount > 0));
        Assert.Contains(advice.Recommendations, r => r.Title == "Снизьте нагрузку");
    }

    private static ByteArrayContent Pdf(string text)
    {
        var content = new ByteArrayContent(System.Text.Encoding.UTF8.GetBytes(text));
        content.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        return content;
    }
}
