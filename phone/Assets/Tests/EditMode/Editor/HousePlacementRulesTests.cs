using System.Collections.Generic;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    public sealed class HousePlacementRulesTests
    {
        static HouseFloorPlanData MakePlan()
        {
            return new HouseFloorPlanData
            {
                rooms = new List<HouseRoomDto>
                {
                    new HouseRoomDto
                    {
                        id = 0,
                        tag = "living_room",
                        areaSqM = 16f,
                        polygon = new List<Vector2>
                        {
                            new Vector2(-2f, -2f), new Vector2(2f, -2f), new Vector2(2f, 2f), new Vector2(-2f, 2f)
                        }
                    }
                },
                walls = new List<HouseWallDto>
                {
                    new HouseWallDto
                    {
                        wallIndex = 0,
                        roomId = 0,
                        a = new Vector2(-2f, -2f),
                        b = new Vector2(2f, -2f),
                        inward = new Vector2(0f, 1f),
                        lengthMeters = 4f,
                        openings = new List<WallOpeningDto>
                        {
                            new WallOpeningDto { kind = "window", offsetAlong = 2f, width = 1f, bottomY = 0.9f, topY = 2f }
                        }
                    }
                },
                portals = new List<HousePortalDto>
                {
                    new HousePortalDto { portalId = "p0", center = new Vector2(2f, 0f), normal = new Vector2(-1f, 0f), width = 0.9f, height = 2.1f }
                },
            };
        }

        [Test]
        public void ValidatePlacementAcceptsValidAndRejectsClearanceViolations()
        {
            var plan = MakePlan();
            var goodWall = new HousePlacementDto
            {
                id = "ok",
                propRole = "painting",
                ruleType = "wall_mounted",
                roomId = 0,
                wallIndex = 0,
                position = new Vector3(-1.2f, 1.5f, -2f),
                dimensions = new Vector3(0.5f, 0.4f, 0.05f),
            };
            Assert.IsTrue(HousePlacementRules.ValidatePlacement(plan, goodWall, null, out _));

            var badOpening = new HousePlacementDto
            {
                id = "bad-op",
                propRole = "painting",
                ruleType = "wall_mounted",
                roomId = 0,
                wallIndex = 0,
                position = new Vector3(0f, 1.5f, -2f),
                dimensions = new Vector3(0.5f, 0.4f, 0.05f),
            };
            Assert.IsFalse(HousePlacementRules.ValidatePlacement(plan, badOpening, null, out _));

            var badPortal = new HousePlacementDto
            {
                id = "bad-portal",
                propRole = "cabinet",
                ruleType = "floor_against_wall",
                roomId = 0,
                position = new Vector3(1.8f, 0f, 0f),
                dimensions = new Vector3(0.5f, 1.1f, 0.35f),
            };
            Assert.IsFalse(HousePlacementRules.ValidatePlacement(plan, badPortal, null, out _));

            HousePlacementRules.ResolvePlacementWorldPose(goodWall, Matrix4x4.identity, out Vector3 worldPos, out Quaternion rot);
            Assert.AreEqual(-1.2f, worldPos.x, 1e-3f);
            Assert.AreEqual(2f, worldPos.z, 1e-3f);
            Assert.IsNotNull(rot);

            // Walkway spine between origin (0,0) and portal (2,0) rejects intruding floor prop.
            var badWalkway = new HousePlacementDto
            {
                id = "bad-walk",
                propRole = "cabinet",
                ruleType = "floor_against_wall",
                roomId = 0,
                position = new Vector3(0.8f, 0f, 0.2f),
                dimensions = new Vector3(0.5f, 1.1f, 0.35f),
            };
            Assert.IsFalse(HousePlacementRules.ValidatePlacement(plan, badWalkway, null, out _));

            // Ceiling overhead prop too close to a wall (<0.58m) is rejected.
            var badCeil = new HousePlacementDto
            {
                id = "bad-ceil",
                propRole = "lamp",
                ruleType = "ceiling_overhead",
                roomId = 0,
                position = new Vector3(0f, 2.3f, -1.7f),
                dimensions = new Vector3(0.36f, 0.28f, 0.36f),
            };
            Assert.IsFalse(HousePlacementRules.ValidatePlacement(plan, badCeil, null, out _));
        }
    }
}
