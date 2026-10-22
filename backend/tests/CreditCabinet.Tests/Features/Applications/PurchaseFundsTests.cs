using System.Net;
using CreditCabinet.Api.Features.Applications.Dtos;
using CreditCabinet.Tests.Support;

namespace CreditCabinet.Tests.Features.Applications;

public class PurchaseFundsTests
{
    [Fact]
    public async Task Purchase_cost_and_own_funds_are_saved_and_unknown_stays_null()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var id = Guid.NewGuid();
        var request = Scenario.DraftOf();
        var withFunds = request with { Form = request.Form with { PurchaseCost = 5_000_000, OwnFunds = 500_000 } };
        var saved = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", withFunds, 0, "k1")).ReadAsync<ApplicationDto>();
        Assert.Equal(5_000_000, saved.Form.PurchaseCost);
        Assert.Equal(500_000, saved.Form.OwnFunds);

        var cleared = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft",
            request with { Form = request.Form with { PurchaseCost = null, OwnFunds = null } }, saved.Version, "k2")).ReadAsync<ApplicationDto>();
        Assert.Null(cleared.Form.PurchaseCost); // неизвестное не превращается в ноль
        Assert.Null(cleared.Form.OwnFunds);
    }

    [Fact]
    public async Task Negative_or_absurd_values_are_rejected_with_the_field_name()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var request = Scenario.DraftOf();
        var bad = request with { Form = request.Form with { PurchaseCost = -1, OwnFunds = 2_000_000_000_000 } };
        var response = await client.SendAsync(HttpMethod.Put, $"/api/applications/{Guid.NewGuid()}/draft", bad, 0, "k3");
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var error = await response.ErrorAsync(400);
        Assert.True(error.Fields!.ContainsKey("purchaseCost") && error.Fields.ContainsKey("ownFunds"));
    }

    [Fact]
    public async Task Old_drafts_without_the_new_fields_are_still_read()
    {
        using var app = new TestApp();
        var client = await app.ClientAsync();
        var id = Guid.NewGuid();
        var draft = await (await client.SendAsync(HttpMethod.Put, $"/api/applications/{id}/draft", Scenario.DraftOf(), 0, "k4")).ReadAsync<ApplicationDto>();
        var read = await (await client.GetAsync($"/api/applications/{id}")).ReadAsync<ApplicationDto>();
        Assert.Equal(draft.Version, read.Version);
        Assert.Null(read.Form.PurchaseCost);
    }
}
