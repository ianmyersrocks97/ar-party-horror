using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    public sealed class HouseFloorPlanTests
    {
        [Test]
        public void CoordinateConversionFlipsZDeterministically()
        {
            var rh = new Vector3(1.5f, 2.2f, -3.4f);
            var lh = HouseFloorPlan.RoomRhToUnityLh(rh);
            Assert.AreEqual(1.5f, lh.x, 1e-4f);
            Assert.AreEqual(2.2f, lh.y, 1e-4f);
            Assert.AreEqual(3.4f, lh.z, 1e-4f);

            var back = HouseFloorPlan.UnityLhToRoomRhXZ(HouseFloorPlan.RoomRhToUnityLhXZ(new Vector2(-2.1f, 4.7f)));
            Assert.AreEqual(-2.1f, back.x, 1e-4f);
            Assert.AreEqual(4.7f, back.y, 1e-4f);
        }

        [Test]
        public void ParseHouseResponseHandlesValidAndMalformedJsonSafely()
        {
            Assert.IsNull(HouseFloorPlan.ParseHouseResponse(null));
            Assert.IsNull(HouseFloorPlan.ParseHouseResponse("{bad json"));
            Assert.IsNull(HouseFloorPlan.ParseHouseResponse("{\"plan\":{}}"));

            const string json = @"{
              ""activeStyleId"": ""FP_07_CENTURY_BRICK"",
              ""runRound"": 2,
              ""plan"": {
                ""version"": 1,
                ""sessionId"": ""s1"",
                ""roomId"": ""room-a"",
                ""frameId"": ""f1"",
                ""ceilingHeightMeters"": 2.6,
                ""bounds"": { ""min"": [-3, 0, -2], ""max"": [6, 2.6, 2] },
                ""rooms"": [
                  { ""id"": 0, ""name"": ""Living"", ""tag"": ""living_room"", ""polygon"": [[-3,-2],[3,-2],[3,2],[-3,2]], ""floorY"": 0, ""ceilingY"": 2.6, ""areaSqM"": 24 },
                  { ""id"": 1, ""name"": ""Bath"", ""tag"": ""wet_room"", ""polygon"": [[3,-2],[6,-2],[6,2],[3,2]], ""floorY"": 0, ""ceilingY"": 2.6, ""areaSqM"": 12 }
                ],
                ""walls"": [
                  { ""wallIndex"": 0, ""roomId"": 0, ""a"": [-3,-2], ""b"": [3,-2], ""inward"": [0,1], ""bottomY"": 0, ""topY"": 2.6, ""lengthMeters"": 6, ""openings"": [] }
                ],
                ""portals"": [
                  { ""portalId"": ""p1"", ""fromRoomId"": 0, ""toRoomId"": 1, ""center"": [3,0], ""normal"": [1,0], ""width"": 0.95, ""height"": 2.1 }
                ],
                ""furniture"": []
              },
              ""placements"": [],
              ""scars"": []
            }";

            var resp = HouseFloorPlan.ParseHouseResponse(json);
            Assert.IsNotNull(resp);
            Assert.AreEqual("FP_07_CENTURY_BRICK", resp.activeStyleId);
            Assert.AreEqual(2, resp.plan.rooms.Count);
            Assert.AreEqual(1, resp.plan.portals.Count);

            var zones = new RoomZones();
            Matrix4x4 align = Matrix4x4.TRS(new Vector3(5f, 0f, -2f), Quaternion.Euler(0f, 90f, 0f), Vector3.one);
            zones.ImportFromHouse(resp.plan, align, resetCurrentRoom: true);
            Assert.AreEqual(2, zones.Count);
            Assert.AreEqual("living_room", zones.GetRoomTag(0));
            Assert.AreEqual("wet_room", zones.GetRoomTag(1));

            // Transformed portal center/normal must match AR world frame BEFORE testing identity.
            var transformed = zones.ExportPortals(Matrix4x4.identity);
            Assert.AreEqual(1, transformed.Count);
            Assert.AreEqual(5f, transformed[0].center.x, 1e-3f);
            Assert.AreEqual(5f, transformed[0].center.y, 1e-3f);
            var roundTripped = zones.ExportPortals(align.inverse);
            Assert.AreEqual(3f, roundTripped[0].center.x, 1e-3f);
            Assert.AreEqual(0f, roundTripped[0].center.y, 1e-3f);
            Vector3 room0PointAr = align.MultiplyPoint3x4(new Vector3(1.5f, 0f, 0f));
            Vector3 room1PointAr = align.MultiplyPoint3x4(new Vector3(4.5f, 0f, 0f));
            Assert.AreEqual(0, zones.At(room0PointAr));
            Assert.AreEqual(1, zones.At(room1PointAr));

            // Non-reset re-import preserves current room index and mid-crossing doorway state; Undo clears undone child room tag.
            zones.SetCurrentRoom(1);
            zones.ImportFromHouse(resp.plan, align, resetCurrentRoom: false);
            Assert.AreEqual(1, zones.Current);
            zones.ImportFromHouse(resp.plan, Matrix4x4.identity, resetCurrentRoom: true);
            Assert.AreEqual(0, zones.Current);
            zones.Tick(null, new Vector3(2.8f, 0f, 0f));
            zones.Tick(null, new Vector3(3.08f, 0f, 0f)); // crossed plane, not yet past 0.22m margin
            zones.ImportFromHouse(resp.plan, Matrix4x4.identity, resetCurrentRoom: false);
            zones.Tick(null, new Vector3(3.26f, 0f, 0f)); // past margin -> must complete crossing to room 1
            Assert.AreEqual(1, zones.Current);
            zones.Undo();
            Assert.AreEqual(1, zones.Count);
            Assert.AreEqual("custom", zones.GetRoomTag(1));

            // Identity export matches room coordinates cleanly
            zones.ImportFromHouse(resp.plan, Matrix4x4.identity, resetCurrentRoom: true);
            var exported = zones.ExportPortals(Matrix4x4.identity);
            Assert.AreEqual(1, exported.Count);
            Assert.AreEqual(3f, exported[0].center.x, 1e-3f);
            Assert.AreEqual(0f, exported[0].center.y, 1e-3f);
        }
    }
}
