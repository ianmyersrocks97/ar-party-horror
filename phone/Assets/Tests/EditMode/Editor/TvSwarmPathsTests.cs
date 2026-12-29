using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class TvSwarmPathsTests
    {
        static readonly Matrix4x4 Mark = Matrix4x4.identity;

        [Test]
        public void LateJoinMatchesContinuousPlayAndBudgetsDropOnlyTheTail()
        {
            var live = new TvSwarmPaths(82);
            var a = new Matrix4x4[200];
            var b = new Matrix4x4[200];
            live.Fill(Mark, 2f, 100, a);
            Assert.AreEqual(200, live.Fill(Mark, 6f, 200, a));
            var joined = new TvSwarmPaths(82);
            Assert.AreEqual(200, joined.Fill(Mark, 6f, 1000, b));
            CollectionAssert.AreEqual(a, b);
            var prefix = new Matrix4x4[50];
            Assert.AreEqual(50, live.Fill(Mark, 6f, 100, prefix));
            for (int i = 0; i < prefix.Length; i++) Assert.AreEqual(a[i], prefix[i]);
            new TvSwarmPaths(83).Fill(Mark, 6f, 200, b);
            Assert.AreNotEqual(a[0], b[0]);
        }

        [TestCase(50)]
        [TestCase(100)]
        [TestCase(200)]
        public void AllBudgetsSpillFromEverySideAndDissolve(int limit)
        {
            var paths = new TvSwarmPaths(458);
            var frames = new Matrix4x4[200];
            Assert.Zero(paths.Fill(Mark, -1f, limit, frames));
            Assert.Zero(paths.Fill(Mark, float.NaN, limit, frames));
            Assert.Zero(paths.Fill(Mark, 5f, 0, frames));
            int first = paths.Fill(Mark, .35f, limit, frames);
            Assert.AreEqual(limit / 10, first);
            for (int i = 0; i < first; i++)
                Assert.That(Mathf.Max(Mathf.Abs(frames[i].m03), Mathf.Abs(frames[i].m23)), Is.InRange(.109f, .21f));
            Assert.AreEqual(limit, paths.Fill(Mark, 5f, limit, frames));
            int quadrants = 0;
            for (int i = 0; i < limit; i++)
            {
                var m = frames[i];
                quadrants |= 1 << ((m.m03 < 0 ? 1 : 0) + (m.m23 < 0 ? 2 : 0));
                Assert.That(m.m11, Is.InRange(.035f, .055f));
            }
            Assert.AreEqual(15, quadrants);
            Assert.AreEqual(limit, paths.Fill(Mark, 7f, limit, frames));
            Assert.That(paths.Fill(Mark, 11.6f, limit, frames), Is.InRange(1, limit - 1));
            Assert.Zero(paths.Fill(Mark, 12f, limit, frames));
        }

        [Test]
        public void BeetlesFaceTheirDirectionOfTravelOnATiltedMark()
        {
            var paths = new TvSwarmPaths(-12);
            var pose = Matrix4x4.TRS(new Vector3(3f, 1f, -2f), Quaternion.Euler(-82f, 35f, 4f), Vector3.one);
            var local = new Matrix4x4[200];
            var world = new Matrix4x4[200];
            var later = new Matrix4x4[200];
            paths.Fill(Mark, 6f, 200, local);
            paths.Fill(pose, 6f, 200, world);
            paths.Fill(pose, 6.005f, 200, later);
            for (int i = 0; i < world.Length; i++)
            {
                Assert.AreEqual(pose * local[i], world[i]);
                Assert.AreEqual(.004f, local[i].m13, 1e-6f);
                Vector3 normal = world[i].GetColumn(1);
                Vector3 forward = world[i].GetColumn(2);
                Vector3 travel = later[i].GetColumn(3) - world[i].GetColumn(3);
                Assert.Greater(Vector3.Dot(normal.normalized, pose.MultiplyVector(Vector3.up)), .999f);
                Assert.Greater(Vector3.Dot(forward.normalized, travel.normalized), .995f);
            }
        }
    }
}
