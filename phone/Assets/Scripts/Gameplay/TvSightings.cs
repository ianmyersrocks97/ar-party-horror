using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>Only fresh, agreeing sightings of the upright, calibrated TV artwork can establish a new room lock.</summary>
    public sealed class TvSightings
    {
        int lastImage = -1, count;
        long lastPicture = -1;
        float firstTime, lastTime;
        Matrix4x4 first;
        public Matrix4x4 Average { get; private set; }

        public static bool Upright(Matrix4x4 mark) =>
            Vector3.Dot(mark.GetColumn(2), Vector3.up) >= Mathf.Cos(20f * Mathf.Deg2Rad);

        public static bool Agrees(Matrix4x4 a, Matrix4x4 b) =>
            Vector3.Distance(a.GetColumn(3), b.GetColumn(3)) <= .04f &&
            Quaternion.Angle(a.rotation, b.rotation) <= 3f;

        public bool Push(Matrix4x4 mark, int image, long picture, float now)
        {
            if (image <= lastImage || picture <= lastPicture) return false;
            lastImage = image;
            lastPicture = picture;
            if (!Upright(mark)) { count = 0; return false; }
            if (count == 0 || now - lastTime > .3f || !Agrees(first, mark))
            {
                firstTime = lastTime = now;
                first = Average = mark;
                count = 1;
                return false;
            }
            if (now - lastTime < .065f) return false;
            lastTime = now;
            float ratio = 1f / ++count;
            Average = Matrix4x4.TRS(Vector3.Lerp(Average.GetColumn(3), mark.GetColumn(3), ratio),
                Quaternion.Slerp(Average.rotation, mark.rotation, ratio), Vector3.one);
            return count >= 3 && now - firstTime < .75f;
        }

        private static bool Numbers(JToken token, int length)
        {
            if (!(token is JArray array) || array.Count != length) return false;
            foreach (var n in array)
                if ((n.Type != JTokenType.Integer && n.Type != JTokenType.Float) || !(Mathf.Abs((float)n) <= 1000f)) return false;
            return true;
        }

        public static bool TryRead(string json, string frame, string expectedRevision, bool registering,
            out string revision, out Matrix4x4 roomFromTv)
        {
            revision = null;
            roomFromTv = Matrix4x4.identity;
            try
            {
                var data = JObject.Parse(json);
                if (string.IsNullOrEmpty(frame) || data["frameId"]?.Type != JTokenType.String ||
                    (string)data["frameId"] != frame || data["revision"]?.Type != JTokenType.String ||
                    (string)data["artwork"] != RoomMarkerSource.Tv ||
                    data["widthMeters"]?.Type != JTokenType.Float ||
                    (float)data["widthMeters"] != RoomMarkerSource.TvMeters) return false;
                revision = (string)data["revision"];
                if (string.IsNullOrWhiteSpace(revision) || expectedRevision != null && expectedRevision != revision) return false;
                if (registering)
                    return data["mark"]?.Type == JTokenType.Null && data["canRegister"]?.Type == JTokenType.Boolean && (bool)data["canRegister"];
                if (!(data["mark"] is JObject mark) || mark["frameId"]?.Type != JTokenType.String ||
                    !Numbers(mark["at"], 3) || !Numbers(mark["turn"], 4)) return false;
                return RoomSetup.TryReadMark(mark.ToString(), frame, out roomFromTv) &&
                       roomFromTv.m13 >= 0f && roomFromTv.m13 <= 4f && Upright(roomFromTv);
            }
            catch (System.Exception) { return false; }
        }
    }
}
