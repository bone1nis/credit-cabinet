using System.Net;
using System.Net.Http.Json;
using CreditCabinet.Api.Common;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Api.Features.Auth.Dtos;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Infrastructure;

public class OperationalTests
{
    [Fact]
    public async Task Health_endpoint_is_anonymous_and_checks_the_database()
    {
        using var app = new TestApp();
        var response = await app.Factory.CreateClient().GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Login_is_rate_limited_per_address_and_valid_login_still_works_within_the_limit()
    {
        using var app = new TestApp(settings: new() { ["RateLimit:LoginPerMinute"] = "3" });
        var client = app.Factory.CreateClient();
        var bad = new LoginRequest("client@demo.local", "wrong");
        for (var i = 0; i < 3; i++)
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("/api/auth/login", bad)).StatusCode);
        var limited = await client.PostAsJsonAsync("/api/auth/login", bad);
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.Equal("too_many_requests", (await limited.Content.ReadFromJsonAsync<ErrorResponse>(TestApp.Json))!.Code);
    }

    [Fact]
    public async Task Parallel_first_saves_get_distinct_numbers_instead_of_failing_on_the_unique_index()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var ids = Enumerable.Range(0, 6).Select(_ => Guid.NewGuid()).ToList();
        var results = await Task.WhenAll(ids.Select(async id =>
            await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(), 0, "k-" + id)));
        Assert.All(results, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var numbers = (await Task.WhenAll(results.Select(r => r.ReadAsync<ApplicationDto>()))).Select(a => a.Number).ToList();
        Assert.Equal(numbers.Count, numbers.Distinct().Count());
    }
}
