#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests.EditMode
{
    [TestFixture]
    public sealed class SupportCreatureAndOcclusionTests
    {
        [Test]
        public void ComputeForbiddenObstacleVolumes_FiltersPlayableInvalidRadiiAndSortsDeterministically()
        {
            Assert.IsEmpty(OcclusionVolumeBuilder.ComputeForbiddenObstacleVolumes(null));

            RoomPackageV2 pkg = CreatePackageWithBindings(new List<RoomNodeBindingV2>
            {
                null,
                new RoomNodeBindingV2
                {
                    nodeId = "playable-center",
                    position = new[] { 0.0, 0.0, 0.0 },
                    enterRadiusMeters = 1.5,
                    exitHysteresisMeters = 0.2,
                    forbidden = false,
                    role = "patrol",
                    source = "host_placed"
                },
                new RoomNodeBindingV2
                {
                    nodeId = "zone-zeta",
                    position = new[] { 2.0, 0.0, -1.0 },
                    enterRadiusMeters = 1.25,
                    exitHysteresisMeters = 0.25,
                    forbidden = true,
                    role = "forbidden",
                    source = "host_placed"
                },
                new RoomNodeBindingV2
                {
                    nodeId = "zone-alpha",
                    position = new[] { -1.5, 0.0, 2.0 },
                    enterRadiusMeters = 1.0,
                    exitHysteresisMeters = 0.25,
                    forbidden = true,
                    role = "forbidden",
                    source = "host_placed"
                },
                new RoomNodeBindingV2
                {
                    nodeId = "zone-nan-radius",
                    position = new[] { 1.0, 0.0, 1.0 },
                    enterRadiusMeters = double.NaN,
                    exitHysteresisMeters = 0.25,
                    forbidden = true,
                    role = "forbidden",
                    source = "host_placed"
                },
                new RoomNodeBindingV2
                {
                    nodeId = "zone-zero-radius",
                    position = new[] { 1.0, 0.0, 1.0 },
                    enterRadiusMeters = 0.0,
                    exitHysteresisMeters = 0.25,
                    forbidden = true,
                    role = "forbidden",
                    source = "host_placed"
                },
                new RoomNodeBindingV2
                {
                    nodeId = "zone-neg-radius",
                    position = new[] { 1.0, 0.0, 1.0 },
                    enterRadiusMeters = -2.0,
                    exitHysteresisMeters = 0.25,
                    forbidden = true,
                    role = "forbidden",
                    source = "host_placed"
                },
                new RoomNodeBindingV2
                {
                    nodeId = "zone-nan-pos",
                    position = new[] { double.PositiveInfinity, 0.0, 0.0 },
                    enterRadiusMeters = 1.5,
                    exitHysteresisMeters = 0.25,
                    forbidden = true,
                    role = "forbidden",
                    source = "host_placed"
                },
                new RoomNodeBindingV2
                {
                    nodeId = "zone-clamped-huge",
                    position = new[] { 0.5, 0.0, 0.5 },
                    enterRadiusMeters = 50.0,
                    exitHysteresisMeters = 0.25,
                    forbidden = true,
                    role = "forbidden",
                    source = "host_placed"
                },
                new RoomNodeBindingV2
                {
                    nodeId = "zone-clamped-tiny",
                    position = new[] { -0.5, 0.0, -0.5 },
                    enterRadiusMeters = 0.01,
                    exitHysteresisMeters = 0.25,
                    forbidden = true,
                    role = "forbidden",
                    source = "host_placed"
                }
            });

            List<OcclusionObstacleVolume> volumes = OcclusionVolumeBuilder.ComputeForbiddenObstacleVolumes(pkg);

            Assert.AreEqual(4, volumes.Count);
            Assert.AreEqual("zone-alpha", volumes[0].nodeId);
            Assert.AreEqual("zone-clamped-huge", volumes[1].nodeId);
            Assert.AreEqual("zone-clamped-tiny", volumes[2].nodeId);
            Assert.AreEqual("zone-zeta", volumes[3].nodeId);

            // zone-alpha: radius 1.0 -> diameter 2.0, room bounds Y [0, 3] capped at MaxForbiddenObstacleHeightMeters (0.9m), centerY 0.45.
            Assert.That(volumes[0].size.x, Is.EqualTo(2.0f).Within(1e-4f));
            Assert.That(volumes[0].size.y, Is.EqualTo(OcclusionVolumeBuilder.MaxForbiddenObstacleHeightMeters).Within(1e-4f));
            Assert.That(volumes[0].size.z, Is.EqualTo(2.0f).Within(1e-4f));
            Assert.That(volumes[0].center.y, Is.EqualTo(OcclusionVolumeBuilder.MaxForbiddenObstacleHeightMeters * 0.5f).Within(1e-4f));

            // Clamping checks
            Assert.That(volumes[1].size.x, Is.EqualTo(OcclusionVolumeBuilder.MaxObstacleExtentMeters).Within(1e-4f));
            Assert.That(volumes[2].size.x, Is.EqualTo(OcclusionVolumeBuilder.MinObstacleExtentMeters).Within(1e-4f));

            // Room bounds proxy generates 1 floor slab + 4 perimeter walls with positive finite extents.
            List<OcclusionObstacleVolume> proxyVolumes = OcclusionVolumeBuilder.ComputeRoomBoundsProxyVolumes(pkg);
            Assert.AreEqual(5, proxyVolumes.Count);
            for (int i = 0; i < proxyVolumes.Count; i++)
            {
                Assert.IsTrue(CoordinateFrameMath.IsFinite(proxyVolumes[i].center));
                Assert.IsTrue(CoordinateFrameMath.IsFinite(proxyVolumes[i].size));
                Assert.Greater(proxyVolumes[i].size.x, 0f);
                Assert.Greater(proxyVolumes[i].size.y, 0f);
                Assert.Greater(proxyVolumes[i].size.z, 0f);
            }
        }

        [Test]
        public void ParseCreatures_HandlesNullMalformedAndAliveDeadEntriesSafely()
        {
            Assert.IsEmpty(SupportCreatureLogic.ParseCreatures(null));
            Assert.IsEmpty(SupportCreatureLogic.ParseCreatures(new JObject()));
            Assert.IsEmpty(SupportCreatureLogic.ParseCreatures(new JObject { ["you"] = JValue.CreateNull() }));
            Assert.IsEmpty(SupportCreatureLogic.ParseCreatures(new JObject
            {
                ["you"] = JValue.CreateNull(),
                ["haunt"] = new JObject { ["creatures"] = "not-an-array" }
            }));

            var rawHaunt = new JObject
            {
                ["creatures"] = new JArray
                {
                    JValue.CreateNull(),
                    "bad-primitive",
                    new JObject { ["id"] = "", ["nodeId"] = "n1", ["health"] = 20, ["alive"] = true },
                    new JObject { ["id"] = "missing-node", ["health"] = 20, ["alive"] = true },
                    new JObject { ["id"] = "c-alive", ["nodeId"] = "node-a", ["health"] = 20, ["alive"] = true },
                    new JObject { ["id"] = "c-dead", ["nodeId"] = "node-b", ["health"] = 0, ["alive"] = false },
                    new JObject { ["id"] = "c-malformed-fields", ["nodeId"] = "node-c", ["health"] = "oops", ["alive"] = "nope" }
                },
                ["strikeTargets"] = new JArray { "c-alive", JValue.CreateNull(), 42, "c-dead" }
            };

            List<SupportCreatureState> creatures = SupportCreatureLogic.ParseCreatures(rawHaunt);
            Assert.AreEqual(3, creatures.Count);

            Assert.AreEqual("c-alive", creatures[0].id);
            Assert.AreEqual("node-a", creatures[0].nodeId);
            Assert.AreEqual(20, creatures[0].health);
            Assert.IsTrue(creatures[0].alive);

            Assert.AreEqual("c-dead", creatures[1].id);
            Assert.AreEqual("node-b", creatures[1].nodeId);
            Assert.AreEqual(0, creatures[1].health);
            Assert.IsFalse(creatures[1].alive);

            Assert.AreEqual("c-malformed-fields", creatures[2].id);
            Assert.AreEqual(0, creatures[2].health);
            Assert.IsFalse(creatures[2].alive);

            HashSet<string> targets = SupportCreatureLogic.ParseStrikeTargets(rawHaunt);
            Assert.AreEqual(2, targets.Count);
            Assert.IsTrue(targets.Contains("c-alive"));
            Assert.IsTrue(targets.Contains("c-dead"));

            // Also works when passed an outer snapshot JObject containing null you + haunt.
            var outerSnapshot = new JObject
            {
                ["you"] = JValue.CreateNull(),
                ["haunt"] = rawHaunt
            };
            Assert.AreEqual(3, SupportCreatureLogic.ParseCreatures(outerSnapshot).Count);
        }

        [Test]
        public void SelectNearestStrikableTarget_RanksByDistanceFiltersDeadAndStrikableAndBreaksTiesDeterministically()
        {
            var nodePositions = new Dictionary<string, Vector3>(StringComparer.Ordinal)
            {
                ["node-closest-not-strikable"] = new Vector3(0.5f, 0f, 0f),
                ["node-closest-dead"] = new Vector3(0.6f, 0f, 0f),
                ["node-near"] = new Vector3(1.5f, 0f, 0f),
                ["node-far"] = new Vector3(4.0f, 0f, 0f),
                ["node-tie-left"] = new Vector3(-2.0f, 0f, 0f),
                ["node-tie-right"] = new Vector3(2.0f, 0f, 0f),
                ["node-nan"] = new Vector3(float.NaN, 0f, 0f)
            };

            Func<string, Vector3?> lookup = nodeId =>
                nodePositions.TryGetValue(nodeId, out Vector3 p) ? (Vector3?)p : null;

            var creatures = new List<SupportCreatureState>
            {
                new SupportCreatureState("c-not-strikable", "node-closest-not-strikable", 20, true),
                new SupportCreatureState("c-dead", "node-closest-dead", 0, false),
                new SupportCreatureState("c-far", "node-far", 20, true),
                new SupportCreatureState("c-near", "node-near", 20, true),
                new SupportCreatureState("c-nan", "node-nan", 20, true),
                new SupportCreatureState("c-missing-node", "node-unknown", 20, true)
            };

            var strikeTargets = new HashSet<string>(StringComparer.Ordinal)
            {
                "c-dead", "c-far", "c-near", "c-nan", "c-missing-node"
            };

            string selected = SupportCreatureLogic.SelectNearestStrikableTarget(
                creatures,
                strikeTargets,
                lookup,
                Vector3.zero);
            Assert.AreEqual("c-near", selected);

            // Deterministic Ordinal tie-break independent of input order.
            var tieOrderA = new List<SupportCreatureState>
            {
                new SupportCreatureState("creature-b", "node-tie-right", 20, true),
                new SupportCreatureState("creature-a", "node-tie-left", 20, true)
            };
            var tieOrderB = new List<SupportCreatureState>
            {
                new SupportCreatureState("creature-a", "node-tie-left", 20, true),
                new SupportCreatureState("creature-b", "node-tie-right", 20, true)
            };
            var tieTargets = new HashSet<string>(StringComparer.Ordinal) { "creature-a", "creature-b" };

            Assert.AreEqual(
                "creature-a",
                SupportCreatureLogic.SelectNearestStrikableTarget(tieOrderA, tieTargets, lookup, Vector3.zero));
            Assert.AreEqual(
                "creature-a",
                SupportCreatureLogic.SelectNearestStrikableTarget(tieOrderB, tieTargets, lookup, Vector3.zero));

            // Null / empty safety
            Assert.IsNull(SupportCreatureLogic.SelectNearestStrikableTarget(null, tieTargets, lookup, Vector3.zero));
            Assert.IsNull(SupportCreatureLogic.SelectNearestStrikableTarget(tieOrderA, null, lookup, Vector3.zero));
            Assert.IsNull(SupportCreatureLogic.SelectNearestStrikableTarget(tieOrderA, tieTargets, null, Vector3.zero));
            Assert.IsNull(SupportCreatureLogic.SelectNearestStrikableTarget(tieOrderA, tieTargets, lookup, new Vector3(float.NaN, 0f, 0f)));
        }

        private static RoomPackageV2 CreatePackageWithBindings(List<RoomNodeBindingV2> bindings)
        {
            double[][] identity =
            {
                new[] { 1.0, 0.0, 0.0, 0.0 },
                new[] { 0.0, 1.0, 0.0, 0.0 },
                new[] { 0.0, 0.0, 1.0, 0.0 },
                new[] { 0.0, 0.0, 0.0, 1.0 }
            };

            return new RoomPackageV2
            {
                schemaVersion = RoomPackageV2.ExpectedSchemaVersion,
                version = RoomPackageV2.ExpectedVersion,
                roomId = "room-test",
                frameId = new string('a', 64),
                mapRevision = 1,
                reconstructionBackend = "mapanything-apache",
                units = RoomPackageV2.ExpectedUnits,
                metersPerUnit = RoomPackageV2.ExpectedMetersPerUnit,
                coordinateSystem = RoomPackageV2.ExpectedCoordinateSystem,
                up = new[] { 0.0, 1.0, 0.0 },
                matrixConvention = RoomPackageV2.ExpectedMatrixConvention,
                reconstructionToRoom = identity,
                roomToReconstruction = identity,
                bounds = new RoomAabbV2
                {
                    min = new[] { -4.0, 0.0, -4.0 },
                    max = new[] { 4.0, 3.0, 4.0 }
                },
                actorClearanceMeters = 0.45,
                nodeBindings = bindings
            };
        }
    }
}
#endif
