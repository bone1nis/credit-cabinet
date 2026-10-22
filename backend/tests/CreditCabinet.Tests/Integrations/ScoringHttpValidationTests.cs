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

public class ScoringHttpValidationTests
{
    private sealed class ScoreHandler : HttpMessageHandler
    {
        public bool Complete { get; set; }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(Complete
                    ? """{"score":95,"risk_level":"low","probability_of_default":0,"factors":[],"model_version":"test-http"}"""
                    : """{"score":95,"risk_level":"low","factors":[],"model_version":"test-http"}""",
                    Encoding.UTF8, "application/json"),
            });
    }

    [Fact]
    public async Task Invalid_http_score_keeps_pipeline_pending_then_recovers_and_what_if_preserves_state_on_error()
    {
        using var handler = new ScoreHandler();
        using var http = new HttpClient(handler) { BaseAddress = new Uri("http://score.test") };
        using var host = new TestApp(scoringClient: new ScoringHttpClient(http, TimeProvider.System));
        var client = await host.ClientAsync();
        var submitted = await Scenario.SubmitAsync(client);
        Assert.Equal(ApplicationStatus.Scoring, submitted.Status);
        Assert.Null(submitted.Scoring);
        Assert.Null(submitted.Offer);
        Assert.NotNull(submitted.Processing);

        handler.Complete = true;
        host.Clock.Advance(TimeSpan.FromMinutes(5));
        await host.WithScopeAsync(sp => sp.GetRequiredService<BackgroundJobs>().ResumePipelineAsync(default));
        var before = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.False(StatusMachine.IsSystemStage(before.Status));
        Assert.Equal(95, before.Scoring!.Score);
        Assert.Equal(0, before.Scoring.ProbabilityOfDefault);
        Assert.Null(before.Processing);
        Assert.NotNull(before.Navigator);

        handler.Complete = false;
        var error = await (await client.SendAsync(HttpMethod.Post, $"/api/applications/{submitted.Id}/what-if",
            new WhatIfRequest(2_000_000, 24))).ErrorAsync(503);
        Assert.Equal("service_unavailable", error.Code);
        var after = await (await client.GetAsync($"/api/applications/{submitted.Id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(JsonSerializer.Serialize(before, TestApp.Json), JsonSerializer.Serialize(after, TestApp.Json));
    }
}
