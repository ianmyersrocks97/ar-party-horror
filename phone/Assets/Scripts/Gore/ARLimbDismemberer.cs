using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

namespace ARPartyHorror.Haunt
{
    /// <summary>Small transient death effects independent of the live combat rig.
    /// A slot holds one severable segment, two static hulls and one spray emitter.
    /// All slots share a single cut and two surface materials.</summary>
    public sealed class ARLimbDismemberer : IDisposable
    {
        public const int Capacity = 4;
        public const float Lifetime = 4.2f;
        public Action<Vector3,Vector3> Impact { get; set; }
        public int ActiveCount { get; private set; }
        readonly Slot[] slots = new Slot[Capacity];
        readonly List<Transform> bones = new List<Transform>(96);
        Mesh proximal, distal;
        Texture2D tissue;
        Material outer, inner, drop;
        int next;
        bool disposed, attempted;

        sealed class Slot
        {
            public GameObject root;
            public Rigidbody upper, lower;
            public CharacterJoint joint;
            public ParticleSystem spray;
            public GoreLimbContact first, second, drops;
            public float left;
        }

        public bool Prepare()
        {
            if (disposed) return false;
            if (attempted) return proximal && distal && inner;
            attempted = true;
            var shader = Resources.Load<Shader>("GoreLimb");
            if (!shader || !shader.isSupported) return false;
            // Slice a closed, convex, static limb only once. The imported full
            // character is non-convex and cannot be safely capped by EzySlice.
            var proxy = GoreLimbMesh.Create();
            try
            {
                var hull = EzySlice.Slicer.Slice(proxy,
                    new EzySlice.Plane(Vector3.zero,new Vector3(.21f,1,.12f).normalized),
                    new EzySlice.TextureRegion(0,0,1,1),1);
                if (hull == null) return false;
                proximal = hull.lowerHull;
                distal = hull.upperHull;
                if (!proximal || !distal || proximal.subMeshCount != 2 || distal.subMeshCount != 2)
                    return false;
            }
            finally { Release(proxy); }
            tissue = GoreLimbMesh.Tissue();
            outer = new Material(shader) { name = "Haunt ruptured hide" };
            outer.SetColor("_Tint",new Color(.32f,.175f,.139f));
            outer.SetTexture("_Tissue",tissue);
            outer.SetFloat("_Rough",.57f);
            inner = new Material(outer) { name = "Haunt wet cut" };
            inner.SetColor("_Tint",new Color(.41f,.023f,.043f));
            inner.SetFloat("_Interior",1);
            inner.SetFloat("_Rough",.26f);
            drop = new Material(inner) { name = "Haunt spray" };
            drop.SetFloat("_Drop",1);
            for(int i=0;i<Capacity;i++) slots[i] = CreateSlot();
            return true;
        }

        static GameObject Make(string name, Transform parent)
        {
            var go = new GameObject(name) { layer = 2, hideFlags = HideFlags.DontSave };
            if(parent) go.transform.SetParent(parent,false);
            return go;
        }

        Rigidbody Body(Slot s,Mesh mesh, out GoreLimbContact relay)
        {
            var go = Make("Static limb section",s.root.transform);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = go.AddComponent<MeshRenderer>();
            renderer.sharedMaterials = new[] {outer,inner};
            renderer.receiveShadows = false;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            var collider = go.AddComponent<CapsuleCollider>();
            collider.radius = .045f;
            collider.height = .154f;
            collider.center = new Vector3(0,mesh == distal ? .081f : -.082f,0);
            var body = go.AddComponent<Rigidbody>();
            body.mass = .28f;
            body.maxAngularVelocity = 14;
            body.collisionDetectionMode = CollisionDetectionMode.ContinuousSpeculative;
            relay = go.AddComponent<GoreLimbContact>();
            relay.Owner = this;
            return body;
        }

        Slot CreateSlot()
        {
            var s = new Slot { root = Make("Haunt break",null) };
            s.root.SetActive(false);
            s.upper = Body(s,proximal,out s.first);
            s.lower = Body(s,distal,out s.second);
            var go = Make("Spray",s.root.transform);
            s.spray = go.AddComponent<ParticleSystem>();
            var main = s.spray.main;
            main.playOnAwake = false;
            main.loop = false;
            main.maxParticles = 32;
            main.startLifetime = new ParticleSystem.MinMaxCurve(.25f,.79f);
            main.startSize = new ParticleSystem.MinMaxCurve(.009f,.027f);
            main.gravityModifier = 1.2f;
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            var emission = s.spray.emission;
            emission.enabled = false;
            var shape = s.spray.shape;
            shape.shapeType = ParticleSystemShapeType.Cone;
            shape.angle = 26;
            shape.radius = .015f;
            var collision = s.spray.collision;
            collision.enabled = true;
            collision.type = ParticleSystemCollisionType.World;
            collision.mode = ParticleSystemCollisionMode.Collision3D;
            collision.collidesWith = 1 << 2;
            collision.enableDynamicColliders = false;
            collision.quality = ParticleSystemCollisionQuality.Medium;
            collision.lifetimeLoss = 1;
            collision.sendCollisionMessages = true;
            var renderer = go.GetComponent<ParticleSystemRenderer>();
            renderer.renderMode = ParticleSystemRenderMode.Stretch;
            renderer.lengthScale = 1.4f;
            renderer.velocityScale = .009f;
            renderer.sharedMaterial = drop;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.receiveShadows = false;
            s.drops = go.AddComponent<GoreLimbContact>();
            s.drops.Owner = this;
            s.first.Spray = s.drops.Spray = s.spray;
            return s;
        }

        public void Burst(Vector3 point,Vector3 normal,float force,bool gib)
            => BurstAt(null,point,normal,force,gib);

        public void BurstAt(MonsterBody monster,Vector3 point,Vector3 normal,float force,bool gib)
        {
            if (!(point.sqrMagnitude < 1e10f) || !(normal.sqrMagnitude < 1e10f) ||
                float.IsNaN(force) || float.IsInfinity(force) || !Prepare()) return;
            normal = normal.sqrMagnitude > .0001f ? normal.normalized : Vector3.up;
            Vector3 axis = Vector3.Cross(normal,Vector3.forward);
            if (axis.sqrMagnitude < .04f) axis = Vector3.right;
            float scale = 1;
            if(monster) Fit(monster,ref point,ref axis,ref scale);
            int index = next;
            next = (next+1)%Capacity;
            Slot s = slots[index];
            Retire(s);
            var rotation = Quaternion.FromToRotation(Vector3.up,axis);
            ResetBody(s.upper,point,rotation,scale);
            ResetBody(s.lower,point,rotation,scale);
            // PhysX removes a snapped joint. Re-arm that component only, never
            // the bodies, meshes, particle systems or renderers.
            if (!s.joint) s.joint = s.upper.gameObject.AddComponent<CharacterJoint>();
            s.joint.autoConfigureConnectedAnchor = false;
            s.joint.anchor = s.joint.connectedAnchor = Vector3.zero;
            s.joint.connectedBody = s.lower;
            s.joint.breakForce = gib ? 5 : 9;
            s.joint.breakTorque = .38f;
            s.joint.enableCollision = false;
            s.first.Reported = s.first.Broken = s.second.Reported = s.drops.Reported = false;
            s.spray.transform.SetPositionAndRotation(point,Quaternion.FromToRotation(Vector3.forward,normal));
            s.left = Lifetime;
            s.root.SetActive(true);
            ActiveCount++;
            if (!Application.isPlaying) return;
            float speed = Mathf.Clamp(force*.18f,.8f,3.6f);
            Vector3 drift = normal*speed+Vector3.up*1.15f;
            Vector3 pull = (rotation*Vector3.up)*(gib?2.35f:1.28f);
            Vector3 spin = rotation*new Vector3(6,2,9);
            Kick(s.upper,drift-pull,-spin);
            Kick(s.lower,drift+pull,spin);
            var main = s.spray.main;
            main.startSpeed = new ParticleSystem.MinMaxCurve(speed*.7f,speed+1.85f);
            s.spray.Play(false);
            s.spray.Emit(gib?24:14);
        }

        // Use the nearest actual animated forearm and freeze its pose at impact.
        // The proxy is independent of stream updates and of the character's lifetime.
        void Fit(MonsterBody monster,ref Vector3 point,ref Vector3 axis,ref float scale)
        {
            bones.Clear();
            monster.GetComponentsInChildren(true,bones);
            Transform left=null,right=null,lh=null,rh=null;
            foreach(var b in bones)
            {
                switch(b.name)
                {
                    case "LeftForeArm": case "bone_25": case "leg_front_left": case "wing_left": left=b; break;
                    case "RightForeArm": case "bone_9": case "leg_front_right": case "wing_right": right=b; break;
                    case "LeftHand": case "bone_26": case "paw_front_left": case "wing_tip_left": lh=b; break;
                    case "RightHand": case "bone_10": case "paw_front_right": case "wing_tip_right": rh=b; break;
                }
            }
            bones.Clear();
            if(!left || !lh || (right && rh && (right.position-point).sqrMagnitude<(left.position-point).sqrMagnitude))
            { left=right; lh=rh; }
            if(!left || !lh) return;
            Vector3 v = lh.position-left.position;
            if(!(v.sqrMagnitude > .0025f && v.sqrMagnitude < 1.44f)) return;
            point = (lh.position+left.position)*.5f;
            axis = v.normalized;
            scale = Mathf.Clamp(v.magnitude/.339f,.5f,1.65f);
        }

        static void ResetBody(Rigidbody body,Vector3 point,Quaternion rotation,float scale)
        {
            body.transform.localScale = Vector3.one*scale;
            body.transform.SetPositionAndRotation(point,rotation);
        }
        static void Kick(Rigidbody body,Vector3 velocity,Vector3 spin)
        {
            body.velocity = velocity;
            body.angularVelocity = spin;
            body.WakeUp();
        }

        void Retire(Slot s)
        {
            if(s == null || s.left<=0) return;
            s.left = 0;
            if(s.root)
            {
                s.spray.Stop(false,ParticleSystemStopBehavior.StopEmittingAndClear);
                s.root.SetActive(false);
            }
            ActiveCount--;
        }

        public void Tick(float dt)
        {
            if(disposed || ActiveCount == 0 || !(dt>0)) return;
            foreach(var s in slots)
            {
                if(s.left<=0) continue;
                if(s.left<=dt) Retire(s);
                else s.left -= dt;
            }
        }

        public void Clear()
        {
            foreach(var s in slots) Retire(s);
            next = 0;
        }

        public void Dispose()
        {
            if(disposed) return;
            disposed = true;
            Clear();
            Impact = null;
            foreach(var slot in slots) if(slot!=null) Release(slot.root);
            Release(proximal); Release(distal); Release(tissue);
            Release(inner); Release(outer); Release(drop);
        }

        static void Release(Object resource)
        {
            if(!resource) return;
            if(Application.isPlaying) Object.Destroy(resource);
            else Object.DestroyImmediate(resource);
        }
    }
}
