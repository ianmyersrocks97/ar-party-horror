using NUnit.Framework;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class HorrorFrameAuditTests
    {
        [Test]
        public void LostTrackingBackgroundAndRestartAreExcludedFromIntervals()
        {
            var s = new HorrorFrameAudit.Samples();
            Assert.IsTrue(double.IsNaN(s.Percentile(50)));
            s.Frame(0, true);
            s.Frame(.025, true);
            s.Frame(10, false);
            s.Frame(1200, true);
            s.Frame(1200.025, true);
            s.Interrupt();
            s.Frame(2400, true);
            s.Frame(double.NaN, true);
            s.Frame(3000, true);
            Assert.AreEqual(2, s.Frames);
            Assert.AreEqual(.05, s.Seconds, 1e-6);
            Assert.IsFalse(s.Complete);
        }

        [Test]
        public void CumulativeRanksAndLongHitchesPreserveWorstFrame()
        {
            var s = new HorrorFrameAudit.Samples();
            double t = 0;
            s.Frame(t, true);
            for (int i = 0; i < 100; i++)
            {
                t += i < 90 ? .02 : i < 96 ? .05 : i < 99 ? .08 : 1.3;
                s.Frame(t, true);
            }
            Assert.AreEqual(20, s.Percentile(50));
            Assert.AreEqual(50, s.Percentile(95));
            Assert.AreEqual(80, s.Percentile(99));
            Assert.AreEqual(1000, s.Percentile(100));
            Assert.AreEqual(1300, s.MaxMs, 1e-5);
            Assert.AreEqual(10, s.Over40Ms);
        }

        [Test]
        public void TenTrackedMinutesSealSamplesAndThermalReadFailuresStayUnknown()
        {
            var s = new HorrorFrameAudit.Samples();
            Assert.AreEqual(-1, s.PeakThermal);
            s.Thermal(2);
            s.Thermal(3);
            s.Thermal(-1);
            Assert.AreEqual(-1, s.ThermalStatus);
            Assert.AreEqual(3, s.PeakThermal);
            for (int i = 0; i <= 18010; i++) s.Frame(i/30.0, true);
            Assert.IsTrue(s.Complete);
            Assert.AreEqual(18000, s.Frames);
            Assert.AreEqual(600, s.Seconds, 1e-6);
            Assert.AreEqual(33.25, s.Percentile(95));
        }
    }
}
