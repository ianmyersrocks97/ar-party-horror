using System;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    // Only the host opens this window. Never advance through a break or replay a missed burst locally.
    public static class TvSwarmCue
    {
        static int Number(JToken token)
        {
            if (!(token is JValue v) || token.Type != JTokenType.Integer) return -1;
            if (v.Value is long n && n >= 0 && n <= int.MaxValue) return (int)n;
            return v.Value is int i ? i : -1;
        }

        public static int Limit(MinotaurView view)
        {
            if (!(view?.raw?["tvSwarm"] is JObject cue)) return 0;
            if (cue["limit"] == null) return TvSwarmPaths.Capacity;
            int n = Number(cue["limit"]);
            return n == 50 || n == 100 || n == 200 ? n : 0;
        }

        public static bool TryRead(MinotaurView view, string frame, string revision, int stop, double now,
            out int seed, out float seconds)
        {
            seed = 0;
            seconds = 0;
            if (view == null || view.stopped || view.hostPaused || view.stopGeneration != stop ||
                !(view.IsWerewolfHaunt || view.IsScarecrowHaunt) ||
                !(view.phase == "R1" || view.phase == "R2" || view.phase == "R3") ||
                !(view.raw?["tvSwarm"] is JObject cue) ||
                string.IsNullOrEmpty(frame) || string.IsNullOrEmpty(revision) ||
                (cue["frameId"] as JValue)?.Value as string != frame ||
                (cue["revision"] as JValue)?.Value as string != revision) return false;

            double age = now - view.receivedAt;
            int elapsed = Number(cue["elapsedMs"]), id = Number(cue["seed"]);
            if (id <= 0 || elapsed < 0 || !(age >= 0 && age <= .6)) return false;
            // LAN snapshots normally arrive every 100 ms. A stalled socket cannot extend the effect.
            float t = elapsed * .001f + (float)Math.Min(age, .15);
            if (t >= TvSwarmPaths.Duration) return false;
            seed = id;
            seconds = t;
            return true;
        }
    }

    // Shed visual work on slow frames. Don't bounce between quality levels within a burst.
    public sealed class TvSwarmBudget
    {
        public int Limit { get; private set; } = TvSwarmPaths.Capacity;
        int frames, misses;
        float window;

        public void Sample(float dt)
        {
            if (!(dt > 0) || Limit == 0) return;
            window += Mathf.Min(.10f, dt);
            frames++;
            if (window < .6f) return;
            float mean = window / frames;
            misses = mean > .038f ? misses + 1 : 0;
            if (misses >= 2 && (mean > .055f || Limit == 50)) Limit = 0;
            else if (misses > 0 && Limit > 50) Limit /= 2;
            frames = 0;
            window = 0;
        }
    }

    internal sealed class TvSwarm : IDisposable
    {
        TvSwarmRenderer renderer;
        Matrix4x4[] matrices;
        TvSwarmPaths paths;
        TvSwarmBudget budget;
        int seed, peak, samples;
        float elapsed, last;
        bool failed;

        public void Show(Camera camera, Matrix4x4 mark, float floorY, int id, float seconds, int limit)
        {
            if (failed || !camera || !camera.isActiveAndEnabled) return;
            try
            {
                if (renderer == null)
                {
                    renderer = new TvSwarmRenderer();
                    if (!renderer.Available)
                    {
                        Debug.LogWarning("[TvSwarm] Instancing or vertex animation unavailable. Skipping effect.");
                        failed = true;
                        return;
                    }
                    matrices = new Matrix4x4[TvSwarmPaths.Capacity];
                }
                if (seed != id)
                {
                    Hide();
                    seed = id;
                    paths = new TvSwarmPaths(id);
                    budget = new TvSwarmBudget();
                    last = 0;
                }
                if (samples > 0)
                {
                    float dt = Time.unscaledDeltaTime;
                    elapsed += dt;
                    // Mesh upload and the first shader draw can hitch once on an otherwise cool phone.
                    if (samples > 2) budget.Sample(dt);
                }
                samples++;
                if (budget.Limit == 0) return;
                // Ease out packet jitter, jumping forward only on a genuine catch-up.
                float next = last + Time.unscaledDeltaTime;
                last = samples == 1 || seconds > next + .2f ? seconds :
                    Mathf.Max(last, Mathf.Min(seconds + .08f, Mathf.Lerp(next, seconds, .2f)));
                int count = paths.Fill(mark, last, Mathf.Min(limit, budget.Limit), matrices, floorY);
                peak = Mathf.Max(peak, count);
                if (count > 0) renderer.Draw(camera, matrices, count, last);
            }
            catch (Exception ex)
            {
                failed = true;
                Debug.LogWarning("[TvSwarm] Skipped effect: " + ex.Message);
            }
        }

        public void Hide()
        {
            if (samples == 0) return;
            Debug.Log($"[TvSwarm] peak={peak} limit={budget.Limit} frames={samples} meanMs={1000f * elapsed / Mathf.Max(1, samples - 1):F1}");
            samples = peak = 0;
            elapsed = 0;
        }

        public void Dispose()
        {
            Hide();
            renderer?.Dispose();
            renderer = null;
            matrices = null;
            paths = null;
            seed = 0;
            failed = false;
        }
    }
}
