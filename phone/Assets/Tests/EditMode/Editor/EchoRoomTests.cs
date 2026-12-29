using System.Collections;
using System.Collections.Generic;
using System.Reflection;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.TestTools;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class EchoRoomTests
    {
        static readonly int[] Ids = {
            1,9,10,18,20,25,26,27,32,33,38,40,41,42,43,44,45,46,49,50,
            101,102,103,106,107,108,109,110,111,113,114,120,123,125,
            133,136,137,142,143,144,147,148,150,151,152,165,172,173,185,193,194
        };

        static T Read<T>(EchoRoom room, string field) =>
            (T)typeof(EchoRoom).GetField(field, BindingFlags.NonPublic | BindingFlags.Instance).GetValue(room);

        [Test]
        public void OnlyTheFiftyOneLocalEffectsCanRun()
        {
            var accepted = new List<int>();
            for (int id = -1; id <= 500; id++) if (EchoRoom.Supports(id)) accepted.Add(id);
            CollectionAssert.AreEqual(Ids, accepted);
            var room = new EchoRoom();
            room.Prepare(0);
            Assert.False(room.Ready(0));
            Assert.False(room.Ready(43));
            Assert.False(room.Play(43, null));
            room.Stop();
            room.Dispose();
            room.Prepare(43);
            Assert.False(room.Ready(43));
            room.Dispose();
            Assert.IsNull(Read<AudioSource>(room, "voice"));
        }

        [UnityTest]
        public IEnumerator ScheduledSoundsHaveALoadableClipAndStopWithTheCase()
        {
            var camera = new GameObject("Room sound check").AddComponent<Camera>();
            try
            {
                using (var room = new EchoRoom())
                {
                    Assert.False(room.Play(32, camera));
                    foreach (int id in Ids) if (id >= 26 && id <= 50) room.Prepare(id);
                    Assert.IsNull(Read<Mesh>(room, "mesh"), "the sound-only tier should not load graphics");
                    var source = Read<AudioSource>(room,"voice");
                    Assert.IsTrue(source);
                    Assert.AreEqual(AmbientLaneMixer.Safety.HighPassHz,
                        source.GetComponent<AudioHighPassFilter>().cutoffFrequency, .1f);
                    var fingerprints = new HashSet<string>();
                    foreach (int id in Ids)
                    {
                        if (id < 26 || id > 50) continue;
                        AudioClip clip = Read<AudioClip[]>(room, "clips")[id];
                        Assert.IsNotNull(clip, "R" + id);
                        double deadline = UnityEditor.EditorApplication.timeSinceStartup + 5;
                        while (clip.loadState == AudioDataLoadState.Loading &&
                               UnityEditor.EditorApplication.timeSinceStartup < deadline) yield return null;
                        Assert.True(room.Ready(id), "unavailable sound R" + id);
                        Assert.False(room.Play(id, camera, silent: true), "Camazotz must not hear R" + id);
                        Assert.IsNull(source.clip);
                        Assert.True(room.Play(id, camera), "unavailable sound R" + id);
                        string key = clip.name;
                        foreach (float t in new[] { .12f, .44f, .72f })
                        {
                            room.Tick(t);
                            Assert.LessOrEqual(source.volume, .51f);
                            key += "/" + source.pitch + "/" + source.panStereo + "/" + source.volume;
                        }
                        Assert.True(fingerprints.Add(key), "duplicate cue R" + id);
                        room.Stop();
                        Assert.IsNull(source.clip);
                        Assert.Zero(Read<int>(room,"active"));
                    }
                    Assert.AreEqual(14, fingerprints.Count);
                    room.Prepare(165);
                    Assert.True(room.Play(165, camera, silent: true), "allow the effigy without its creak");
                    Assert.IsNull(source.clip);
                    Assert.True(room.Play(40, camera));
                    room.Tick(.43f);
                    Assert.AreEqual(1, Read<int>(room, "pulse"));
                    room.Tick(.37f);
                    Assert.AreEqual(1, Read<int>(room, "pulse"), "host jitter re-armed a clock tick");
                    room.Tick(.43f);
                    Assert.AreEqual(1, Read<int>(room, "pulse"));
                    room.Tick(.9f);
                    Assert.AreEqual(2, Read<int>(room, "pulse"));
                    room.Stop();
                }
            }
            finally { Object.DestroyImmediate(camera.gameObject); }
        }

        [Test]
        public void ReceiverNoiseLoopsOnlyAfterALongCrossfadedBed()
        {
            using (var room = new EchoRoom())
            {
                room.Prepare(42);
                AudioClip hiss = Read<AudioClip>(room,"hiss");
                Assert.That(hiss.length, Is.InRange(1f,2f));
                var data = new float[hiss.samples];
                Assert.True(hiss.GetData(data, 0));
                Assert.AreEqual(data[0], data[data.Length - 1], .0001f);
                float difference = 0;
                for (int i=0; i<1000; i++) difference += Mathf.Abs(data[i]-data[i+1000]);
                Assert.Greater(difference, 100f);
            }
        }

        [Test]
        public void EachLensCueDrawsBoundedDistinctGeometryWithoutMovingTheCamera()
        {
            if (SystemInfo.graphicsDeviceType == GraphicsDeviceType.Null) return;
            var camera = new GameObject("Room lens check").AddComponent<Camera>();
            camera.aspect = 9f / 16;
            camera.transform.position = new Vector3(2,1.6f,4);
            Matrix4x4 original = camera.worldToCameraMatrix;
            try
            {
                using (var room = new EchoRoom())
                {
                    room.Warm(camera);
                    Assert.False(Read<bool>(room,"warmed"));
                    room.Prepare(9);
                    room.Warm(camera);
                    Assert.True(Read<bool>(room,"warmed"));
                    var warm = Read<Mesh>(room,"mesh");
                    Assert.AreEqual(4,warm.vertexCount);
                    foreach (var colour in warm.colors32) Assert.Zero(colour.a);
                    Assert.Zero(Read<int>(room,"active"));
                    var shapes = new HashSet<int>();
                    foreach (int id in Ids)
                    {
                        if (id >= 26 && id <= 50) continue;
                        room.Prepare(id);
                        Assert.True(room.Ready(id));
                        Assert.True(room.Play(id,camera), "unavailable graphics R" + id);
                        room.Tick(.3f);
                        var mesh = Read<Mesh>(room, "mesh");
                        Assert.That(mesh.vertexCount, Is.InRange(4,640), "R" + id);
                        room.Warm(camera);
                        Assert.AreSame(warm,mesh);
                        int key = 19;
                        foreach (Vector3 v in mesh.vertices)
                        {
                            Assert.Less(v.sqrMagnitude,16);
                            key = unchecked(key * 31 + v.GetHashCode());
                        }
                        foreach (Color32 c in mesh.colors32) key = unchecked(key * 31 + c.GetHashCode());
                        Assert.True(shapes.Add(key), "duplicate R" + id);
                        room.Tick(1);
                        Assert.Zero(Read<int>(room,"active"));
                    }
                    Assert.AreEqual(37,shapes.Count);
                    Assert.AreEqual(original,camera.worldToCameraMatrix);
                }
            }
            finally { Object.DestroyImmediate(camera.gameObject); }
        }
    }
}
