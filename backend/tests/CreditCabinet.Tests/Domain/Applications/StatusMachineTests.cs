using CreditCabinet.Domain.Applications;
using CreditCabinet.Domain.Common;

namespace CreditCabinet.Tests.Domain.Applications;

public class StatusMachineTests
{
    [Fact]
    public void Every_status_has_a_row_in_the_table()
    {
        foreach (var status in Enum.GetValues<ApplicationStatus>())
            Assert.True(StatusMachine.Transitions.ContainsKey(status), status.ToString());
    }

    [Theory]
    [InlineData(ApplicationStatus.Draft, ApplicationStatus.Submitted)]
    [InlineData(ApplicationStatus.Decision, ApplicationStatus.ManualReview)]
    [InlineData(ApplicationStatus.ManualReview, ApplicationStatus.NeedDocs)]
    [InlineData(ApplicationStatus.NeedDocs, ApplicationStatus.ManualReview)]
    [InlineData(ApplicationStatus.CounterOffer, ApplicationStatus.Signing)]
    [InlineData(ApplicationStatus.Approved, ApplicationStatus.Closed)]
    public void Allowed_transitions(ApplicationStatus from, ApplicationStatus to) =>
        Assert.True(StatusMachine.CanMove(from, to));

    [Theory]
    [InlineData(ApplicationStatus.Draft, ApplicationStatus.Approved)]
    [InlineData(ApplicationStatus.Submitted, ApplicationStatus.ManualReview)]
    [InlineData(ApplicationStatus.Declined, ApplicationStatus.Approved)]
    [InlineData(ApplicationStatus.Closed, ApplicationStatus.Draft)]
    [InlineData(ApplicationStatus.Scoring, ApplicationStatus.Approved)]
    [InlineData(ApplicationStatus.Signing, ApplicationStatus.Closed)]
    public void Forbidden_transitions(ApplicationStatus from, ApplicationStatus to)
    {
        Assert.False(StatusMachine.CanMove(from, to));
        Assert.Throws<DomainException>(() => StatusMachine.EnsureMove(from, to));
    }

    [Fact]
    public void Final_statuses_have_no_exits() =>
        Assert.All([ApplicationStatus.Declined, ApplicationStatus.Issued, ApplicationStatus.Closed],
            s => Assert.True(StatusMachine.IsFinal(s)));
}
