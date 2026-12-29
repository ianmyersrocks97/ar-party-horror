using System.Collections.Generic;
using UnityEngine;

namespace Haunt.VisualSuite
{
    public sealed partial class WizardActions
    {
        private sealed class Boulder
        {
            public Transform Transform;
            public float Phase, Radius, Size, Born;
        }

        private sealed class Projectile
        {
            public Transform Transform;
            public MeshRenderer Glow;
            public Vector3 Velocity;
            public float Radius, Expiry, NextTrail;
            public bool Stone, Fresh;
        }

        private readonly List<Boulder> orbit = new List<Boulder>();
        private readonly List<Projectile> projectiles = new List<Projectile>();
        private readonly RaycastHit[] projectileHits = new RaycastHit[24];
        private readonly Collider[] launchOverlaps = new Collider[24];
        private MeshRenderer charge;
        private bool chargeFromHand;
        private float chargeBorn, nextLevitate, nextLaunch;
        private Vector3 orbitCenter, orbitNormal;

        public bool IsCharging => charge;
        public int OrbitingBoulderCount => orbit.Count;
        public int ActiveProjectileCount => projectiles.Count;

        public bool Levitate()
        {
            if (!spellsEnabled || !CanAct() || clock < nextLevitate)
                return false;
            nextLevitate = clock + .45f;
            ClearOrbit();
            Ray aim = Aim();
            // Project to the terrain under the player?s aim, even if the reticle
            // is resting on a distant wall. A virtual plane covers untracked rooms.
            Vector3 ahead = Vector3.ProjectOnPlane(aim.direction, Vector3.up).normalized;
            if ((FindSurface(aim, out WizardSurfaceHit surface) && surface.Normal.y >= .55f &&
                    Vector3.Distance(aim.origin, surface.Point) <= 6f) ||
                (FindSurface(new Ray(aim.origin + ahead * 2.5f + Vector3.up * .3f, Vector3.down), out surface) &&
                    surface.Normal.y >= .55f))
            {
                orbitCenter = surface.Point;
                orbitNormal = surface.Normal;
            }
            else
            {
                orbitCenter = aim.origin + ahead * 2.5f - Vector3.up * 1.55f;
                orbitNormal = Vector3.up;
            }

            int count = High ? 8 : 5;
            for (int i = 0; i < count; i++)
            {
                float size = .20f + (i * 3 % 5) * .032f;
                float phase = i * Mathf.PI * 2f / count;
                MeshRenderer boulder = visuals.Solid("Outlined levitation basalt", spellRoot,
                    orbitCenter, new Vector3(size * 1.17f, size, size * .89f),
                    Color.Lerp(Slate, new Color(.41f, .32f, .57f), (i % 4) / 4f), true, true, true);
                orbit.Add(new Boulder
                {
                    Transform = boulder.transform, Phase = phase, Radius = .53f + i % 3 * .13f, Size = size, Born = clock
                });
            }
            visuals.Mark(spellRoot, orbitCenter, orbitNormal, 1.63f, clock);
            visuals.Pulse(spellRoot, orbitCenter, orbitNormal, 1.9f, .53f, WizardVisuals.Violet, clock);
            visuals.Burst(spellRoot, orbitCenter + orbitNormal * .04f, orbitNormal, High, .76f, WizardVisuals.Violet, clock);
            return true;
        }

        public bool ToggleCharge()
        {
            if (!spellsEnabled || !CanAct())
                return false;
            if (charge)
            {
                ClearCharge();
                return true;
            }
            return StartCharge(false);
        }

        public bool Launch()
        {
            if (!spellsEnabled || !CanAct() || clock < nextLaunch || (!charge && orbit.Count == 0))
                return false;
            bool stone = !charge;
            Ray aim = Aim();
            Vector3 origin;
            float radius;
            Transform body;
            MeshRenderer glow = null;
            if (stone)
            {
                int best = FindNearestBoulder(aim.origin);
                Boulder boulder = orbit[best];
                orbit.RemoveAt(best);
                body = boulder.Transform;
                origin = body.position;
                radius = boulder.Size * .45f;
            }
            else
            {
                origin = charge.transform.position;
                radius = .064f + ChargeProgress() * .082f;
                glow = charge;
                body = glow.transform;
                glow.name = "Launched energy orb";
                glow.transform.localScale = Vector3.one * radius * 4.6f;
                charge = null;
                chargeFromHand = false;
            }
            Vector3 point = FindSurface(aim, out WizardSurfaceHit target) ? target.Point : aim.GetPoint(aimDistance);
            Vector3 direction = point - origin;
            if (Vector3.Dot(direction, aim.direction) <= .15f)
                direction = aim.direction;
            direction.Normalize();
            handRecoil -= direction * .11f;
            fingerKick = 1f;
            nextLaunch = clock + .13f;
            if (projectiles.Count >= 12)
            {
                WizardVisuals.Destroy(projectiles[0].Transform.gameObject);
                projectiles.RemoveAt(0);
            }
            projectiles.Add(new Projectile
            {
                Transform = body, Glow = glow, Velocity = direction * (stone ? 10.5f : 14.5f),
                Radius = radius, Expiry = clock + 1.8f, NextTrail = clock, Stone = stone, Fresh = true
            });
            visuals.Burst(spellRoot, origin, direction, false, .23f, WizardVisuals.Cyan, clock);
            return true;
        }

        private bool StartCharge(bool fromHand)
        {
            if (!spellsEnabled || !CanAct())
                return false;
            if (charge)
                return true;
            chargeFromHand = fromHand;
            chargeBorn = clock;
            charge = visuals.Energy("Pinch charge orb", spellRoot, ChargePosition(), Quaternion.identity,
                Vector3.one * .18f, WizardVisuals.Cyan, 3f);
            return true;
        }

        private Vector3 ChargePosition()
        {
            Camera view = View;
            if (chargeFromHand && Tracking && view)
            {
                int index = hand.PinchFinger == 12 ? 2 : 1;
                if (fingerTips[0] && fingerTips[index])
                    return (fingerTips[0].position + fingerTips[index].position) * .5f;
                return (Project(view, hand[4]) + Project(view, hand[hand.PinchFinger])) * .5f;
            }
            if (handModel != null && fingerTips[1])
                return fingerTips[1].position + Aim().direction * .08f;
            return Aim().GetPoint(handDistance);
        }

        private float ChargeProgress() => Mathf.Clamp01((clock - chargeBorn) / .82f);

        private void StepSpells(float delta)
        {
            Camera view = View;
            Vector3 viewDirection = view ? view.transform.forward : transform.forward;
            Quaternion billboard = view ? view.transform.rotation : transform.rotation;
            if (charge)
            {
                float progress = ChargeProgress();
                Transform forming = charge.transform;
                forming.SetPositionAndRotation(ChargePosition(), billboard);
                forming.localScale = Vector3.one * (.16f + .51f * progress + Mathf.Sin(clock * 19f) * .018f);
                visuals.Set(charge, Color.Lerp(WizardVisuals.Cyan, WizardVisuals.Violet, .33f + .28f * Mathf.Sin(clock * 5f)),
                    .71f + progress * .29f, 3f, clock);
            }

            Vector3 tangent = Vector3.Cross(orbitNormal, Vector3.right);
            if (tangent.sqrMagnitude < .01f)
                tangent = Vector3.Cross(orbitNormal, Vector3.forward);
            tangent.Normalize();
            Vector3 across = Vector3.Cross(orbitNormal, tangent);
            Vector3 eye = view ? view.transform.position : transform.position + Vector3.up * 1.55f;
            foreach (Boulder boulder in orbit)
            {
                float age = clock - boulder.Born;
                float angle = boulder.Phase + age * 1.12f;
                float bob = Mathf.Sin(clock * 3f + boulder.Phase) * .104f;
                float rise = Mathf.SmoothStep(-.23f, .93f, age / .55f);
                Vector3 initial = orbitCenter + (tangent * Mathf.Cos(angle) + across * Mathf.Sin(angle)) *
                    boulder.Radius + orbitNormal * rise;
                // The launch patch stays on the terrain. The settled ring follows the player.
                Vector3 ring = new Vector3(Mathf.Cos(angle), 0, Mathf.Sin(angle)) * (1.05f + boulder.Radius);
                Vector3 held = eye + ring + Vector3.up * (bob - .30f + .14f * Mathf.Sin(boulder.Phase * 2));
                boulder.Transform.position = Vector3.Lerp(initial, held, Mathf.SmoothStep(0, 1, (age - .28f) / .64f));
                boulder.Transform.rotation = Quaternion.Euler(age * 37f, angle * 95f, angle * 26f);
            }

            for (int i = projectiles.Count - 1; i >= 0; i--)
            {
                Projectile projectile = projectiles[i];
                Vector3 from = projectile.Transform.position;
                Vector3 motion = projectile.Velocity * delta;
                if (CastProjectile(from, projectile.Radius, motion, projectile.Fresh, out WizardSurfaceHit hit))
                {
                    projectiles.RemoveAt(i);
                    WizardVisuals.Destroy(projectile.Transform.gameObject);
                    HitProjectile(hit.Point, hit.Normal, projectile.Stone);
                    if (Frozen)
                        break;
                    continue;
                }
                projectile.Fresh = false;
                if (clock >= projectile.Expiry)
                {
                    projectiles.RemoveAt(i);
                    WizardVisuals.Destroy(projectile.Transform.gameObject);
                    continue;
                }
                projectile.Transform.position = from + motion;
                if (projectile.Stone)
                    projectile.Transform.Rotate(new Vector3(200f, 76f, 67f) * delta, Space.World);
                else
                    projectile.Transform.rotation = billboard;
                if (clock < projectile.NextTrail)
                    continue;
                projectile.NextTrail = clock + (High ? .038f : .069f);
                visuals.Streak(spellRoot, from - projectile.Velocity.normalized * .27f, from + motion, viewDirection,
                    projectile.Stone ? WizardVisuals.Violet : WizardVisuals.Cyan, clock);
            }
        }

        private void HitProjectile(Vector3 point, Vector3 normal, bool stone)
        {
            Color color = stone ? WizardVisuals.Violet : WizardVisuals.Cyan;
            visuals.Mark(spellRoot, point, normal, stone ? 1.05f : .8f, clock);
            visuals.Pulse(spellRoot, point, normal, stone ? 1.5f : 1.2f, .34f, color, clock);
            visuals.Burst(spellRoot, point + normal * .03f, normal, High, stone ? .9f : .61f, color, clock);
            SignalImpact(point);
        }

        private bool CastProjectile(Vector3 from, float radius, Vector3 motion, bool startOfFlight, out WizardSurfaceHit hit)
        {
            hit = default;
            float distance = motion.magnitude;
            if (distance <= .00001f)
                return false;
            Vector3 direction = motion / distance;
            if (startOfFlight)
            {
                int touching = Physics.OverlapSphereNonAlloc(from, radius, launchOverlaps,
                    projectileLayers, QueryTriggerInteraction.Ignore);
                for (int i = 0; i < touching; i++)
                {
                    Collider collider = launchOverlaps[i];
                    if (IsCasterCollider(collider))
                        continue;
                    bool supportsClosestPoint = collider is BoxCollider || collider is SphereCollider ||
                        collider is CapsuleCollider || (collider is MeshCollider mesh && mesh.convex);
                    Vector3 point = supportsClosestPoint ? collider.ClosestPoint(from) : collider.ClosestPointOnBounds(from);
                    Vector3 normal = from - point;
                    hit = new WizardSurfaceHit(point, normal.sqrMagnitude > .00001f ? normal.normalized : -direction,
                        collider.transform);
                    return true;
                }
            }

            int count = Physics.SphereCastNonAlloc(from, radius, direction, projectileHits, distance,
                projectileLayers, QueryTriggerInteraction.Ignore);
            float nearest = float.PositiveInfinity;
            for (int i = 0; i < count; i++)
            {
                RaycastHit candidate = projectileHits[i];
                if (candidate.distance >= nearest || IsCasterCollider(candidate.collider))
                    continue;
                nearest = candidate.distance;
                hit = new WizardSurfaceHit(candidate.point, candidate.normal, candidate.collider.transform);
            }
            return hit.Target;
        }

        private bool IsCasterCollider(Collider collider) => !collider || (avatar && collider.transform.IsChildOf(avatar));

        private int FindNearestBoulder(Vector3 origin)
        {
            int best = 0;
            float nearest = float.PositiveInfinity;
            for (int i = 0; i < orbit.Count; i++)
            {
                float distance = (orbit[i].Transform.position - origin).sqrMagnitude;
                if (distance < nearest)
                {
                    nearest = distance;
                    best = i;
                }
            }
            return best;
        }

        private void ClearCharge()
        {
            if (charge)
                WizardVisuals.Destroy(charge.gameObject);
            charge = null;
            chargeFromHand = false;
        }

        private void ClearOrbit()
        {
            foreach (Boulder boulder in orbit)
                if (boulder.Transform)
                    WizardVisuals.Destroy(boulder.Transform.gameObject);
            orbit.Clear();
        }

        private void ResetSpells()
        {
            orbit.Clear();
            projectiles.Clear();
            ClearCharge();
            nextLevitate = nextLaunch = 0f;
        }
    }
}
