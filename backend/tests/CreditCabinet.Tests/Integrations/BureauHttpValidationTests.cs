using System.Net;
using System.Text;
using System.Text.Json;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Infrastructure.Background;
using CreditCabinet.Api.Integrations.Http;
using CreditCabinet.Domain.Applications;
using CreditCabinet.Tests.Support;
using Microsoft.Extensions.DependencyInjection;

namespace CreditCabinet.Tests.Integrations;

public class BureauHttpValidationTests
{
    private sealed class BureauHandler : HttpMessageHandler
    {
        public string Body { get; set; } = """
            {"inn":"7701234567","active_loans":0,"total_debt":0,"monthly_payments":0,"max_overdue_days_12m":0}
            """;

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(Body, Encoding.UTF8, "application/json"),
            });
    }

    [Theory]
    [InlineData(0)]
    [InlineData(91)]
    public async Task Incomplete_http_history_keeps_enrichment_until_valid_retry(int overdue)
    {
        using var handler = new BureauHandler();
        using var http = new HttpClient(handler) { BaseAddress = new Uri("http://bureau.test") };
        using var host = new TestApp(bureau: new MlServicesHttpClient(http));
        var client = await host.ClientAsync();
        host.Scoring.Down = true;
        var submitted = await Scenario.SubmitAsync(client);
        Assert.Equal(ApplicationStatus.Enrichment, submitted.Status);
        Assert.NotNull(submitted.Processing);
        Assert.Equal(1, submitted.Processing.Attempts);
        Assert.Null(submitted.Scoring);
        Assert.Null(submitted.Offer);
        Assert.Null(submitted.Enrichment);

        handler.Body = $$"""
            {"inn":"7701234567","active_loans":0,"total_debt":0,"monthly_payments":0,"max_overdue_days_12m":0,"current_overdue_days":{{overdue}}}
            """;
        host.Scoring.Down = false;
        host.Clock.Advance(TimeSpan.FromMinutes(5));
        await host.WithScopeAsync(services => services.GetRequiredService<BackgroundJobs>().ResumePipelineAsync(default));
        var result = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Null(result.Processing);
        Assert.NotNull(result.Scoring);
        Assert.NotNull(result.Enrichment);
        Assert.Equal(overdue, result.Enrichment.CreditHistory!.CurrentOverdueDays);
        Assert.Equal(JsonSerializer.Serialize(submitted.Form, TestApp.Json), JsonSerializer.Serialize(result.Form, TestApp.Json));
        if (overdue > 0)
        {
            Assert.Equal(ApplicationStatus.Declined, result.Status);
            Assert.Null(result.Offer);
        }
        else
        {
            Assert.False(StatusMachine.IsSystemStage(result.Status));
            Assert.NotEqual(ApplicationStatus.Declined, result.Status);
        }
    }
}
