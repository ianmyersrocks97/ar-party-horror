using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>Sample the TV burst directly from the host clock, even after a tracking gap.</summary>
    public sealed class TvSwarmPaths
    {
        public const int Capacity = 200;
        public const float Duration = 12f;
        const int Lanes = 20;

        struct Trail
        {
            public float x, z, edge, speed, start, end, size;
            public float bend, curl, gait, offset;
        }

        readonly Trail[] trails = new Trail[Capacity];

        public TvSwarmPaths(int seed)
        {
            var dice = new System.Random(seed);
            float rotation = (float)dice.NextDouble() * 2f * Mathf.PI;
            for (int lane = 0; lane < Lanes; lane++)
            {
                float angle = rotation + (lane + .23f * (float)dice.NextDouble()) * (2f * Mathf.PI / Lanes);
                float x = Mathf.Cos(angle), z = Mathf.Sin(angle);
                float edge = .11f / Mathf.Max(Mathf.Abs(x), Mathf.Abs(z));
                float speed = .86f + .12f * Mathf.Cos(angle * 3f + rotation);
                float curl = angle * 2f + rotation;
                float lag = .27f * (float)dice.NextDouble();
                for (int wave = 0; wave < 10; wave++)
                {
                    // Interleave lanes so each block of 50 contains five new paths in every wave.
                    int i = ((lane - wave) & 3) * 50 + wave * 5 + lane / 4;
                    float gait = (float)dice.NextDouble() * 2f * Mathf.PI;
                    trails[i] = new Trail
                    {
                        x = x, z = z, edge = edge, speed = speed * (.91f + .18f * (float)dice.NextDouble()),
                        start = wave * .47f + lag + .06f * (float)dice.NextDouble(),
                        end = Duration - .95f * (float)dice.NextDouble(),
                        size = .035f + .019f * (float)dice.NextDouble(),
                        bend = .095f * Mathf.Sin(curl) + .08f * ((float)dice.NextDouble() - .5f),
                        curl = curl, gait = gait,
                        offset = .026f * Mathf.Sin(curl) + .004f * Mathf.Sin(gait)
                    };
                }
            }
        }

        /// <summary>Returns the number of valid world matrices written to the front of output.</summary>
        public int Fill(Matrix4x4 arFromMark, float seconds, int limit, Matrix4x4[] output,
            float floorY = float.NegativeInfinity)
        {
            if (output == null || !(seconds > 0f && seconds < Duration)) return 0;
            limit = Mathf.Min(limit, Mathf.Min(output.Length, Capacity));
            int count = 0;
            for (int i = 0; i < limit; i++)
            {
                Trail t = trails[i];
                float age = seconds - t.start;
                if (age <= 0f || seconds >= t.end) continue;

                // Speed pulses stay monotonic. Follow the tangent of a long bend with tiny lateral darts.
                float d = t.speed * age * (.20f - .005f * age) +
                    .0035f * (Mathf.Sin(15f * age + t.gait) - Mathf.Sin(t.gait));
                float turn = 7f * d + t.curl, step = 56f * d + t.gait;
                float side = t.bend * d * d + .026f * Mathf.Sin(turn) + .004f * Mathf.Sin(step) - t.offset;
                float slope = 2f * t.bend * d + .182f * Mathf.Cos(turn) + .224f * Mathf.Cos(step);
                // Let individuals fan out and weave between neighbours after leaving the edge.
                float fork = 3f * d + t.gait;
                float drift = .115f * Mathf.Sin(fork);
                side += d * drift;
                slope += drift + .345f * d * Mathf.Cos(fork);
                float x = t.x * (t.edge + d) - t.z * side;
                float z = t.z * (t.edge + d) + t.x * side;
                float above = arFromMark.m10 * x + arFromMark.m12 * z + arFromMark.m13 - floorY;
                if (above <= .02f) continue;
                float fade = Mathf.Min(1f, Mathf.Min(age / .22f, (t.end - seconds) / .82f));
                fade = Mathf.Min(fade, (above - .02f) / .12f);
                float size = t.size * fade * fade * (3f - 2f * fade);
                float scale = size / Mathf.Sqrt(1f + slope * slope);
                float fx = scale * (t.x - t.z * slope), fz = scale * (t.z + t.x * slope);

                // In marker space +Y faces the room, +Z points up the picture. Model +Z leads.
                Matrix4x4 m = default;
                m.m00 = fz; m.m20 = -fx;
                m.m11 = size;
                m.m02 = fx; m.m22 = fz;
                m.m03 = x;
                m.m13 = .004f;
                m.m23 = z;
                m.m33 = 1f;
                output[count++] = arFromMark * m;
            }
            return count;
        }
    }
}
