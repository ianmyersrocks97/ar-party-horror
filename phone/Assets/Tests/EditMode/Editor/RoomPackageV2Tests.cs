#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using ARPartyHorror.Spatial.Engine;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests.EditMode
{
    [TestFixture]
    public sealed class RoomPackageV2Tests
    {
        private static readonly string ValidFrameId = new string('a', 64);
        private static readonly string ValidAssetSha = new string('b', 64);

        [Test]
        public void DeserializeAndValidate_AcceptsValidPackageAndBindsLandmarks()
        {
            string json = BuildValidPackageJson();
            RoomPackageV2 pkg = RoomPackageV2.DeserializeAndValidate(json, out List<string> errors);

            Assert.IsNotNull(pkg, "Valid RoomPackage v2 should deserialize cleanly: " + string.Join("; ", errors));
            Assert.IsEmpty(errors);
            Assert.AreEqual("room-haunt-01", pkg.roomId);
            Assert.AreEqual(ValidFrameId, pkg.frameId);
            Assert.AreEqual(2, pkg.mapRevision);
            Assert.IsNull(pkg.roomToARWorld);
            Assert.AreEqual(2, pkg.landmarks.Count);
            Assert.AreEqual(2, pkg.nodeBindings.Count);

            // Landmark lookup and bound coordinate context
            RoomLandmarkV2 door = pkg.landmarks.Find(l => l.id == "lm_front_door");
            Assert.IsNotNull(door);
            Assert.AreEqual("door", door.kind);
            Vector3 unityDoorPos = door.UnityRoomPosition;
            Assert.IsTrue(pkg.TryUnityRoomPointToCanonicalRoom(unityDoorPos, out Vector3 roundTripDoor));
            Assert.Less(Vector3.Distance(door.CanonicalPosition, roundTripDoor), 0.001f);

            // ExitRadiusMeters calculation
            RoomNodeBindingV2 forbidden = pkg.nodeBindings.Find(n => n.nodeId == "node_stairs_hazard");
            Assert.IsNotNull(forbidden);
            Assert.IsTrue(forbidden.forbidden);
            Assert.That(forbidden.ExitRadiusMeters, Is.EqualTo(1.5).Within(1e-9));

            // SerializeForWire guarantees roomToARWorld stays null and re-parses cleanly.
            string wireJson = pkg.SerializeForWire();
            RoomPackageV2 reparsed = RoomPackageV2.DeserializeAndValidate(wireJson, out List<string> reparseErrors);
            Assert.IsNotNull(reparsed);
            Assert.IsEmpty(reparseErrors);
        }

        [Test]
        public void ForbiddenNodeInvariant_RejectsEnterRadiusBelowOneMeterAndAcceptsOneMeterOrMore()
        {
            // Forbidden with enterRadiusMeters == 0.99 must fail validation.
            JObject badObj = JObject.Parse(BuildValidPackageJson());
            badObj["nodeBindings"][1]["forbidden"] = true;
            badObj["nodeBindings"][1]["enterRadiusMeters"] = 0.99;

            RoomPackageV2 rejected = RoomPackageV2.DeserializeAndValidate(badObj.ToString(Formatting.None), out List<string> errors);
            Assert.IsNull(rejected);
            Assert.IsTrue(
                errors.Exists(e => e.IndexOf("Forbidden", StringComparison.OrdinalIgnoreCase) >= 0 &&
                                   e.IndexOf("1.0", StringComparison.Ordinal) >= 0),
                "Expected forbidden enterRadiusMeters >= 1.0m error, got: " + string.Join("; ", errors));

            // Forbidden with enterRadiusMeters == 1.0 must pass.
            JObject okObj = JObject.Parse(BuildValidPackageJson());
            okObj["nodeBindings"][1]["forbidden"] = true;
            okObj["nodeBindings"][1]["enterRadiusMeters"] = 1.0;

            RoomPackageV2 accepted = RoomPackageV2.DeserializeAndValidate(okObj.ToString(Formatting.None), out List<string> okErrors);
            Assert.IsNotNull(accepted, "Forbidden node with enterRadiusMeters == 1.0 should pass: " + string.Join("; ", okErrors));
            Assert.IsEmpty(okErrors);
        }

        [Test]
        public void LandmarkLookupAndCrossReferences_RejectUnknownLandmarkDuplicatesAndOutOfBounds()
        {
            // Unknown landmarkId reference
            JObject unknownRef = JObject.Parse(BuildValidPackageJson());
            unknownRef["nodeBindings"][0]["landmarkId"] = "lm_does_not_exist";
            Assert.IsNull(RoomPackageV2.DeserializeAndValidate(unknownRef.ToString(Formatting.None), out List<string> refErrors));
            Assert.IsTrue(refErrors.Exists(e => e.IndexOf("unknown landmarkId", StringComparison.OrdinalIgnoreCase) >= 0));

            // Duplicate landmark id
            JObject dupLandmark = JObject.Parse(BuildValidPackageJson());
            dupLandmark["landmarks"][1]["id"] = "lm_front_door";
            Assert.IsNull(RoomPackageV2.DeserializeAndValidate(dupLandmark.ToString(Formatting.None), out List<string> dupErrors));
            Assert.IsTrue(dupErrors.Exists(e => e.IndexOf("Duplicate landmark", StringComparison.OrdinalIgnoreCase) >= 0));

            // Landmark outside room bounds
            JObject outOfBounds = JObject.Parse(BuildValidPackageJson());
            outOfBounds["landmarks"][0]["position"] = new JArray(25.0, 1.0, 0.0);
            Assert.IsNull(RoomPackageV2.DeserializeAndValidate(outOfBounds.ToString(Formatting.None), out List<string> oobErrors));
            Assert.IsTrue(oobErrors.Exists(e => e.IndexOf("outside room bounds", StringComparison.OrdinalIgnoreCase) >= 0));
        }

        [Test]
        public void MissingOrCorruptSchema_IsStrictlyRejected()
        {
            // Empty / malformed JSON
            Assert.IsNull(RoomPackageV2.DeserializeAndValidate("", out _));
            Assert.IsNull(RoomPackageV2.DeserializeAndValidate("{not valid json", out _));

            // Unknown extra property (MissingMemberHandling.Error)
            JObject extraProp = JObject.Parse(BuildValidPackageJson());
            extraProp["unexpectedField"] = 123;
            Assert.IsNull(RoomPackageV2.DeserializeAndValidate(extraProp.ToString(Formatting.None), out _));

            // Wrong schemaVersion
            JObject wrongSchema = JObject.Parse(BuildValidPackageJson());
            wrongSchema["schemaVersion"] = "haunt-room-package/1.0";
            Assert.IsNull(RoomPackageV2.DeserializeAndValidate(wrongSchema.ToString(Formatting.None), out _));

            // Non-null roomToARWorld (forbidden from persistence/wire payloads)
            JObject withArWorld = JObject.Parse(BuildValidPackageJson());
            withArWorld["roomToARWorld"] = new JObject { ["tx"] = 1.0 };
            Assert.IsNull(RoomPackageV2.DeserializeAndValidate(withArWorld.ToString(Formatting.None), out List<string> arErrors));
            Assert.IsTrue(arErrors.Exists(e => e.IndexOf("roomToARWorld must be null", StringComparison.OrdinalIgnoreCase) >= 0));

            // Non-rigid / reflected reconstructionToRoom
            JObject badMatrix = JObject.Parse(BuildValidPackageJson());
            badMatrix["reconstructionToRoom"] = new JArray(
                new JArray(-1.0, 0.0, 0.0, 0.0),
                new JArray(0.0, 1.0, 0.0, 0.0),
                new JArray(0.0, 0.0, 1.0, 0.0),
                new JArray(0.0, 0.0, 0.0, 1.0));
            Assert.IsNull(RoomPackageV2.DeserializeAndValidate(badMatrix.ToString(Formatting.None), out List<string> matErrors));
            Assert.IsTrue(matErrors.Exists(e => e.IndexOf("strict rigid", StringComparison.OrdinalIgnoreCase) >= 0));

            // Path traversal in asset reference
            JObject badPath = JObject.Parse(BuildValidPackageJson());
            badPath["assets"]["visual"]["path"] = "../secrets/room.glb";
            Assert.IsNull(RoomPackageV2.DeserializeAndValidate(badPath.ToString(Formatting.None), out List<string> pathErrors));
            Assert.IsTrue(pathErrors.Exists(e => e.IndexOf("safe relative POSIX path", StringComparison.OrdinalIgnoreCase) >= 0));

            // Forbidden prototype pollution id
            JObject protoId = JObject.Parse(BuildValidPackageJson());
            protoId["landmarks"][0]["id"] = "__proto__";
            Assert.IsNull(RoomPackageV2.DeserializeAndValidate(protoId.ToString(Formatting.None), out _));
        }

        [Test]
        public void InMemoryRoomPackageStore_CachesAndValidatesByRoomIdAndRevision()
        {
            var store = new InMemoryRoomPackageStore();
            string json = BuildValidPackageJson();

            Assert.IsTrue(store.TryStoreAndValidate(json, out RoomPackageV2 stored, out IReadOnlyList<string> errors, etag: "\"v2\""));
            Assert.IsNotNull(stored);
            Assert.IsEmpty(errors);

            Assert.IsTrue(store.TryGetCached("room-haunt-01", 2, out RoomPackageV2 cached));
            Assert.AreEqual(ValidFrameId, cached.frameId);
            Assert.IsFalse(store.TryGetCached("room-haunt-01", 99, out _));

            RoomPackageFetchResult fetchResult = null;
            store.FetchPackageAsync("room-haunt-01", 2, r => fetchResult = r);
            Assert.IsNotNull(fetchResult);
            Assert.IsTrue(fetchResult.Success);
            Assert.IsTrue(fetchResult.FromCache);
            Assert.AreEqual("\"v2\"", fetchResult.ETag);

            store.Invalidate("room-haunt-01", 2);
            Assert.IsFalse(store.TryGetLatestCached("room-haunt-01", out _));
        }

        [Test]
        public void InMemoryRoomPackageStore_Rejects304CachedReturnWhenExpectedRevisionMismatches()
        {
            var store = new InMemoryRoomPackageStore((roomId, expectedRev, cachedEtag, onRawResponse) =>
            {
                // Simulate 304 Not Modified (ok=true, empty body) for the cached ETag.
                onRawResponse(true, null, cachedEtag, null);
            });
            string json = BuildValidPackageJson(); // mapRevision == 2
            Assert.IsTrue(store.TryStoreAndValidate(json, out _, out _, etag: "\"v2\""));

            // Requesting latest (null expectedMapRevision): 304 succeeds and returns cached rev 2.
            RoomPackageFetchResult latestResult = null;
            store.FetchPackageAsync("room-haunt-01", null, r => latestResult = r);
            Assert.IsNotNull(latestResult);
            Assert.IsTrue(latestResult.Success);
            Assert.IsTrue(latestResult.FromCache);
            Assert.AreEqual(2, latestResult.Package.mapRevision);

            // Requesting expectedMapRevision == 3 when server replies 304 for cached rev 2: must fail closed.
            RoomPackageFetchResult mismatchResult = null;
            store.FetchPackageAsync("room-haunt-01", 3, r => mismatchResult = r);
            Assert.IsNotNull(mismatchResult);
            Assert.IsFalse(mismatchResult.Success);
            Assert.IsNull(mismatchResult.Package);
            Assert.IsTrue(mismatchResult.FromCache);
            Assert.IsNotEmpty(mismatchResult.Error);
        }

        private static string BuildValidPackageJson()
        {
            var root = new JObject
            {
                ["schemaVersion"] = RoomPackageV2.ExpectedSchemaVersion,
                ["version"] = RoomPackageV2.ExpectedVersion,
                ["roomId"] = "room-haunt-01",
                ["frameId"] = ValidFrameId,
                ["mapRevision"] = 2,
                ["jobId"] = "job-001",
                ["setId"] = "set-001",
                ["reconstructionBackend"] = "mapanything-apache",
                ["units"] = RoomPackageV2.ExpectedUnits,
                ["metersPerUnit"] = RoomPackageV2.ExpectedMetersPerUnit,
                ["scaleConfidence"] = 0.94,
                ["coordinateSystem"] = RoomPackageV2.ExpectedCoordinateSystem,
                ["up"] = new JArray(0.0, 1.0, 0.0),
                ["matrixConvention"] = RoomPackageV2.ExpectedMatrixConvention,
                ["reconstructionToRoom"] = Identity4x4JArray(),
                ["roomToReconstruction"] = Identity4x4JArray(),
                ["roomToARWorld"] = null,
                ["bounds"] = new JObject
                {
                    ["min"] = new JArray(-4.0, 0.0, -4.0),
                    ["max"] = new JArray(4.0, 3.0, 4.0)
                },
                ["actorClearanceMeters"] = 0.45,
                ["assets"] = new JObject
                {
                    ["visual"] = new JObject
                    {
                        ["path"] = "meshes/room-visual.glb",
                        ["sha256"] = ValidAssetSha,
                        ["bytes"] = 4096
                    },
                    ["collision"] = null,
                    ["occlusion"] = null,
                    ["cameras"] = null,
                    ["frames"] = null,
                    ["localizationIndex"] = null
                },
                ["landmarks"] = new JArray
                {
                    new JObject
                    {
                        ["id"] = "lm_front_door",
                        ["kind"] = "door",
                        ["label"] = "Front Door",
                        ["position"] = new JArray(0.0, 1.0, -3.5),
                        ["rotation"] = new JArray(0.0, 0.0, 0.0, 1.0),
                        ["normal"] = new JArray(0.0, 0.0, 1.0),
                        ["bounds"] = null,
                        ["confidence"] = 0.92,
                        ["source"] = "host_placed",
                        ["excludeFromLocalization"] = false
                    },
                    new JObject
                    {
                        ["id"] = "lm_stairs",
                        ["kind"] = "corner",
                        ["label"] = "Stairway Drop",
                        ["position"] = new JArray(2.5, 0.0, 2.5),
                        ["rotation"] = new JArray(0.0, 0.0, 0.0, 1.0),
                        ["normal"] = null,
                        ["bounds"] = null,
                        ["confidence"] = 0.88,
                        ["source"] = "host_placed",
                        ["excludeFromLocalization"] = false
                    }
                },
                ["nodeBindings"] = new JArray
                {
                    new JObject
                    {
                        ["nodeId"] = "tribute-door",
                        ["landmarkId"] = "lm_front_door",
                        ["position"] = new JArray(0.0, 1.0, -3.5),
                        ["enterRadiusMeters"] = 0.75,
                        ["exitHysteresisMeters"] = 0.25,
                        ["forbidden"] = false,
                        ["role"] = "tribute_door",
                        ["source"] = "host_placed"
                    },
                    new JObject
                    {
                        ["nodeId"] = "node_stairs_hazard",
                        ["landmarkId"] = "lm_stairs",
                        ["position"] = new JArray(2.5, 0.0, 2.5),
                        ["enterRadiusMeters"] = 1.2,
                        ["exitHysteresisMeters"] = 0.3,
                        ["forbidden"] = true,
                        ["role"] = "forbidden",
                        ["source"] = "host_placed"
                    }
                },
                ["tracking"] = new JObject
                {
                    ["relocalizationMethod"] = "xfeat-lightglue-pnp",
                    ["readiness"] = "pc_verified",
                    ["physicalPhoneQualified"] = false
                },
                ["physicsReadiness"] = "mesh_verified",
                ["sourceClips"] = new JArray()
            };
            return root.ToString(Formatting.None);
        }

        private static JArray Identity4x4JArray()
        {
            return new JArray(
                new JArray(1.0, 0.0, 0.0, 0.0),
                new JArray(0.0, 1.0, 0.0, 0.0),
                new JArray(0.0, 0.0, 1.0, 0.0),
                new JArray(0.0, 0.0, 0.0, 1.0));
        }
    }
}
#endif
