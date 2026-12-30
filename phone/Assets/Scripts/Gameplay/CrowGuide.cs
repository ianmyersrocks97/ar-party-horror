using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>Project a life-size upright target. The player matches its corners by moving the phone.</summary>
    public sealed class CrowGuide
    {
        public readonly Vector2[] Corners = new Vector2[4];
        private long lastPicture;
        private float firstTime, lastTime;
        private int count;
        private Matrix4x4 first;

        public bool Project(Camera camera, out Matrix4x4 pose)
        {
            pose = Matrix4x4.identity;
            if (!camera || camera.orthographic || camera.transform.up.y < .98f) return false;
            // AR projections can be off-centre. Use the preview's centre ray and project all
            // four corners individually, including the small remaining pitch and roll.
            Vector3 ray = camera.ViewportPointToRay(new Vector3(.5f, .5f, 0)).direction;
            if (!(Mathf.Abs(ray.y) < .19f)) return false;
            Vector3 normal = -Vector3.ProjectOnPlane(ray, Vector3.up).normalized;
            float half = RoomMarkerSource.TvMeters * .5f;
            float depth = half * camera.projectionMatrix.m00 / .56f;
            if (!(depth >= .28f && depth <= 1.6f)) return false;
            Vector3 centre = camera.transform.position + ray * depth;
            pose = Matrix4x4.TRS(centre, Quaternion.LookRotation(Vector3.up, normal), Vector3.one);
            for (int i = 0; i < 4; ++i)
            {
                Vector3 offset = new Vector3((i & 1) == 0 ? -half : half, 0, i < 2 ? -half : half);
                Vector3 p = camera.WorldToViewportPoint(pose.MultiplyPoint3x4(offset));
                if (!(p.z > 0 && p.x > .03f && p.x < .97f && p.y > .23f && p.y < .77f)) return false;
                Corners[i] = p;
            }
            return true;
        }

        public void Clear() => count = 0;

        // Unlike automatic detection the user can wait arbitrarily long before pressing the button.
        // Check motion even on the tap frame and require three distinct camera frames.
        public bool Steady(Matrix4x4 pose, long picture, float now)
        {
            if (count == 0 || picture < lastPicture || now - lastTime > .25f ||
                Vector3.Distance(first.GetColumn(3), pose.GetColumn(3)) > .018f ||
                Quaternion.Angle(first.rotation, pose.rotation) > 2f)
            {
                first = pose;
                firstTime = lastTime = now;
                lastPicture = picture;
                count = 1;
            }
            else if (picture > lastPicture)
            {
                lastPicture = picture;
                lastTime = now;
                count = Mathf.Min(count + 1, 3);
            }
            return count >= 3 && lastTime - firstTime >= .2f;
        }
    }
}
