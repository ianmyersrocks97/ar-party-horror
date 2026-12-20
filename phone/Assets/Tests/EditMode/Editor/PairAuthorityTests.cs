using NUnit.Framework;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class PairAuthorityTests
    {
        [TestCase("set-b", "job-b", true)]
        [TestCase("set-a", "job-b", false)]
        [TestCase("set-b", "job-a", false)]
        [TestCase(null, "job-a", false)]
        [TestCase("set-a", null, false)]
        [TestCase(null, null, true)]
        public void CandidateMustMatchEveryPublishedMapId(string packageSet, string packageJob, bool expected)
        {
            Assert.That(HauntP3Bootstrap.PairingMatchesPackage("set-b", "job-b", packageSet, packageJob),
                Is.EqualTo(expected));
        }

        [TestCase(true, 2, 3, true)]
        [TestCase(true, 1, 3, false)]
        [TestCase(true, 2, 2, false)]
        [TestCase(false, 2, 3, false)]
        public void ResponseMustBelongToTheCurrentJoinAndPackage(
            bool joined, int joinGeneration, int packageGeneration, bool expected)
        {
            Assert.That(HauntP3Bootstrap.PairingScopeIsCurrent(joined, joinGeneration, 2, packageGeneration, 3),
                Is.EqualTo(expected));
        }

        [TestCase("frame-b", "frame-b", "frame-b", true)]
        [TestCase("frame-b", "frame-b", "frame-a", false)]
        [TestCase("frame-b", "frame-a", "frame-b", false)]
        [TestCase("frame-b", null, "frame-b", false)]
        [TestCase(null, null, null, false)]
        public void RegistrationMustUseTheCurrentPackageFrame(
            string headerFrame, string packageFrame, string registeredFrame, bool expected)
        {
            Assert.That(HauntP3Bootstrap.PairingFrameIsCurrent(headerFrame, packageFrame, registeredFrame),
                Is.EqualTo(expected));
        }
    }
}
