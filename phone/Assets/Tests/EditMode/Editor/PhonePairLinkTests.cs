using ARPartyHorror.Haunt;
using NUnit.Framework;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class PhonePairLinkTests
    {
        const string Address = "http://192.168.1.20:3000";
        const string Ticket = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefg";
        const string Pair = "#haunt-pair?setId=Set-1&jobId=Job%3A2&capability=" + Ticket;

        [Test]
        public void PrivatePairingUsesTheLinkAuthority()
        {
            Assert.That(P3JoinFallbackController.TryParse(Address + "/" + Pair, out var target, out var error),
                Is.True, error);
            Assert.That(target.HasPairing, Is.True);
            Assert.That(target.BaseUrl, Is.EqualTo(Address));
            Assert.That(target.PairingOrigin, Is.EqualTo(Address));
            Assert.That(target.Origin, Is.Null);
            Assert.That(target.SetId, Is.EqualTo("Set-1"));
            Assert.That(target.JobId, Is.EqualTo("Job:2"));
            Assert.That(target.Capability, Is.EqualTo(Ticket));
        }

        [TestCase("")]
        [TestCase("?setId=Set-1")]
        [TestCase("?setId=Set-1&jobId=Job-2&capability=short")]
        [TestCase("?setId=Set%20One&jobId=Job-2&capability=" + Ticket)]
        [TestCase("?setId=Set-1&jobId=Job-2&capability=" + Ticket + "%3D")]
        public void RejectsInvalidPrivateFields(string parameters)
        {
            AssertRejected(Address + "/#haunt-pair" + parameters);
        }

        [TestCase("&%73etId=Set-2")]
        [TestCase("&origin=http%3A%2F%2Fother")]
        [TestCase("&capability=")]
        [TestCase("&")]
        public void RejectsExtraOrDuplicateFragmentFields(string suffix)
        {
            AssertRejected(Address + "/" + Pair + suffix);
        }

        [TestCase("setId=Set-2")]
        [TestCase("%6Frigin=")]
        [TestCase("capability")]
        [TestCase("JOBID=Job-3")]
        public void RejectsMixedQueryCredentials(string query)
        {
            AssertRejected(Address + "/?" + query + Pair);
        }

        [Test]
        public void PreservesManualAndLegacyLinks()
        {
            Assert.That(P3JoinFallbackController.TryParse("192.168.1.20:3000", out var manual, out var error),
                Is.True, error);
            Assert.That(manual.BaseUrl, Is.EqualTo(Address));
            Assert.That(manual.HasPairing, Is.False);

            string legacy = Address + "/?origin=https%3A%2F%2Ftracking.local&setId=old&jobId=job&capability=legacy#section";
            Assert.That(P3JoinFallbackController.TryParse(legacy, out var target, out error), Is.True, error);
            Assert.That(target.PairingOrigin, Is.EqualTo("https://tracking.local"));
            Assert.That(target.Capability, Is.EqualTo("legacy"));
        }

        static void AssertRejected(string link)
        {
            Assert.That(P3JoinFallbackController.TryParse(link, out var target, out var error), Is.False);
            Assert.That(target, Is.Null);
            Assert.That(error, Is.EqualTo("The private room pairing link is invalid."));
        }
    }
}
