using System.Collections.Generic;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    public sealed class HouseMeshBuilderTests
    {
        [Test]
        public void WallMeshSubdividesCutsOpeningsAndFacesInward()
        {
            var wall = new HouseWallDto
            {
                wallIndex = 0,
                roomId = 0,
                a = new Vector2(-2f, -2f),
                b = new Vector2(2f, -2f),
                inward = new Vector2(0f, 1f),
                bottomY = 0f,
                topY = 2.6f,
                lengthMeters = 4f,
                openings = new List<WallOpeningDto>
                {
                    new WallOpeningDto { kind = "window", offsetAlong = 2f, width = 1.0f, bottomY = 0.9f, topY = 2.0f },
                },
            };

            Mesh mesh = HouseMeshBuilder.BuildWallMesh(wall, 0.45f);
            try
            {
                Assert.Greater(mesh.vertexCount, 20);
                var tris = mesh.triangles;
                var verts = mesh.vertices;
                Vector2 expectedInward = HouseFloorPlan.RoomRhToUnityLhXZ(wall.inward).normalized;
                Vector3 expectedNormal = new Vector3(expectedInward.x, 0f, expectedInward.y);

                for (int i = 0; i < tris.Length; i += 3)
                {
                    Vector3 a = verts[tris[i]];
                    Vector3 b = verts[tris[i + 1]];
                    Vector3 c = verts[tris[i + 2]];
                    Vector3 n = Vector3.Cross(b - a, c - a).normalized;
                    Assert.Greater(Vector3.Dot(n, expectedNormal), 0.9f, "Wall triangle must wind inward.");

                    Vector3 center = (a + b + c) / 3f;
                    bool insideWindow = center.x > -0.45f && center.x < 0.45f && center.y > 0.95f && center.y < 1.95f;
                    Assert.IsFalse(insideWindow, "Triangle centroid must not fall inside the punched window cutout.");
                }
            }
            finally
            {
                Object.DestroyImmediate(mesh);
            }
        }

        [Test]
        public void FloorCeilingAndFalseDoorwayMeshesBuildValidGeometry()
        {
            var room = new HouseRoomDto
            {
                id = 0,
                polygon = new List<Vector2>
                {
                    new Vector2(-2f, -2f),
                    new Vector2(2f, -2f),
                    new Vector2(2f, 2f),
                    new Vector2(-2f, 2f),
                },
                floorY = 0f,
                ceilingY = 2.6f,
            };

            Mesh floor = HouseMeshBuilder.BuildFloorMesh(room);
            Mesh ceil = HouseMeshBuilder.BuildCeilingMesh(room);
            Mesh door = HouseMeshBuilder.BuildFalseDoorwayMesh(new HousePortalDto
            {
                portalId = "fd1",
                center = new Vector2(2f, 0f),
                normal = new Vector2(-1f, 0f),
                width = 0.9f,
                height = 2.1f,
            });
            try
            {
                Assert.AreEqual(6, floor.triangles.Length);
                Assert.AreEqual(6, ceil.triangles.Length);
                Assert.AreEqual(12, door.triangles.Length); // double-sided false doorway
                Assert.Greater(floor.normals[0].y, 0.9f);
                Assert.Less(ceil.normals[0].y, -0.9f);

                // Degenerate consecutive duplicate vertex polygon must still produce full 4 m^2 floor
                var dupRoom = new HouseRoomDto
                {
                    id = 1,
                    polygon = new List<Vector2>
                    {
                        new Vector2(0f, 0f), new Vector2(2f, 0f), new Vector2(2f, 0f), new Vector2(2f, 2f), new Vector2(0f, 2f)
                    },
                };
                Mesh dupFloor = HouseMeshBuilder.BuildFloorMesh(dupRoom);
                try { Assert.AreEqual(6, dupFloor.triangles.Length); }
                finally { Object.DestroyImmediate(dupFloor); }

                var wall = new HouseWallDto
                {
                    wallIndex = 0,
                    a = new Vector2(-2f, -2f),
                    b = new Vector2(2f, -2f),
                    inward = new Vector2(0f, 1f),
                    lengthMeters = 4f,
                };
                Assert.IsTrue(HouseMeshBuilder.TryWallLocalToUnityRoom(wall, new Vector3(1.5f, 1.2f, 0.25f), out Vector3 pos, out Vector3 inward));
                Assert.AreEqual(-0.5f, pos.x, 1e-3f);
                Assert.AreEqual(1.2f, pos.y, 1e-3f);
                Assert.AreEqual(1.75f, pos.z, 1e-3f);
                Assert.AreEqual(-1f, inward.z, 1e-3f);
            }
            finally
            {
                Object.DestroyImmediate(floor);
                Object.DestroyImmediate(ceil);
                Object.DestroyImmediate(door);
            }
        }
    }
}
