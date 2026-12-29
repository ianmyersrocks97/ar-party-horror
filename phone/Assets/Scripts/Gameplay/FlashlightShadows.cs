using System.Collections.Generic;
using ARPartyHorror.Haunt.Bodycam;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.XR.ARFoundation;

namespace ARPartyHorror.Haunt
{
    /// <summary>One shadow map shared by all monster casters, directly from the
    /// tracked handset's offset beam. No second camera, light or skinned copy.</summary>
    [DisallowMultipleComponent]
    public sealed class FlashlightShadows : MonoBehaviour
    {
        public const int Size = 1024;
        public const float Near = .17f, Far = 8, Cone = 50;
        static readonly int On = Shader.PropertyToID("_HauntShadowOn");
        static readonly int Texture = Shader.PropertyToID("_HauntShadowMap");
        static readonly int ToLamp = Shader.PropertyToID("_HauntWorldToLamp");
        static readonly int ToClip = Shader.PropertyToID("_HauntLampToClip");
        static readonly int Pose = Shader.PropertyToID("_HauntLampPose");
        static List<MonsterBody> Casters => MonsterBody.Active;
        static readonly int Reaction = Shader.PropertyToID("_HauntLampReaction");
        static FlashlightShadows current;
        RoomLocationTracker tracker;
        MinotaurClient client;
        RenderTexture map;
        CommandBuffer draw;
        Material caster;
        bool paused, failed;
        float nextClient;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        static void ResetRegistry()
        {
            Casters.Clear();
            current = null;
            Shader.SetGlobalFloat(On,0);
        }

        internal static void Join(MonsterBody body)
        {
            if(!Casters.Contains(body)) Casters.Add(body);
            if(current || !Application.isPlaying) return;
            var owner=FindObjectOfType<RoomLocationTracker>();
            if(!owner) return;
            if(!owner.TryGetComponent(out current)) current=owner.gameObject.AddComponent<FlashlightShadows>();
        }

        internal static void Leave(MonsterBody body)
        {
            Casters.Remove(body);
            if(Casters.Count==0 && current) Shader.SetGlobalFloat(On,0);
        }

        void OnEnable()
        {
            tracker=GetComponent<RoomLocationTracker>();
            if(!tracker) return;
            current=this;
            RenderPipelineManager.beginCameraRendering+=Begin;
        }

        public static Matrix4x4 WorldToLamp(Transform phone) =>
            Matrix4x4.TRS(phone.position + phone.right*.16f + phone.up*.12f,phone.rotation,Vector3.one).inverse;

        // GL.GetGPUProjectionMatrix(...,true) flips clip Y on top-origin
        // backends. The texture receiver always uses 0.5 + xy/(2*z*tan(25°)).
        public static Matrix4x4 LampProjection() =>
            GL.GetGPUProjectionMatrix(Matrix4x4.Perspective(Cone,1,Near,Far),true) *
            Matrix4x4.Scale(new Vector3(1,1,-1));

        public static bool Allowed(bool live,bool paused,bool kid,bool tracking,int tier,float intensity) =>
            live && !paused && !kid && tracking && tier>=2 && intensity>0;

        public static bool InCone(Matrix4x4 lamp,Bounds bounds)
        {
            var p=lamp.MultiplyPoint3x4(bounds.center);
            float r=bounds.extents.magnitude;
            if(p.z+r<Near || p.z-r>Far) return false;
            float half=p.z*.46630766f+r*1.103378f;
            return Mathf.Abs(p.x)<=half && Mathf.Abs(p.y)<=half;
        }

        void Begin(ScriptableRenderContext context,Camera camera)
        {
            Shader.SetGlobalFloat(On,0);
            if(!tracker || camera!=tracker.TrackedCamera || !tracker.IsActive || paused ||
               failed || Casters.Count==0 || !BodycamDarknessSettings.BodycamEnabled) return;
            if(!client && Time.unscaledTime>=nextClient)
            {
                client=FindObjectOfType<MinotaurClient>();
                nextClient=Time.unscaledTime+1;
            }
            if(!client || !client.isActiveAndEnabled || !client.IsCurrentSession(client.View)) return;
            var phase=client.View.phase;
            if(!Allowed(phase=="R1"||phase=="R2"||phase=="R3",client.ActionsPaused||MonsterBody.Paused,
                BodycamDarknessSettings.KidMode,ARSession.state==ARSessionState.SessionTracking,
                tracker.DirectorTier,BodycamDarknessSettings.FlashlightIntensity)) return;
            if(Record(camera.transform)) context.ExecuteCommandBuffer(draw);
        }

        bool Allocate()
        {
            if(failed) return false;
            if(map && map.IsCreated()) return true;
            if(!SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.RHalf)) { failed=true; return false; }
            if(!caster)
            {
                var shader=Resources.Load<Shader>("HauntFlashShadow");
                if(!shader || !shader.isSupported) { failed=true; return false; }
                caster=new Material(shader) {hideFlags=HideFlags.DontSave};
            }
            if(!map) map=new RenderTexture(Size,Size,16,RenderTextureFormat.RHalf,RenderTextureReadWrite.Linear)
            {
                name="Haunt flashlight shadow",filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp,
                useMipMap=false,autoGenerateMips=false,antiAliasing=1,hideFlags=HideFlags.DontSave
            };
            if(!map.Create()) { failed=true; Free(); return false; }
            draw??=new CommandBuffer { name="Haunt flashlight casters" };
            return true;
        }

        bool Record(Transform phone)
        {
            var lamp=WorldToLamp(phone);
            bool drawing=false;
            foreach(var body in Casters)
            {
                if(!body || !body.CastsLampShadow || body.LampParts==null) continue;
                foreach(var part in body.LampParts)
                {
                    if(!part || !part.enabled || part.forceRenderingOff || !part.gameObject.activeInHierarchy ||
                        (!(part is MeshRenderer) && !(part is SkinnedMeshRenderer)) || !InCone(lamp,part.bounds)) continue;
                    if(!drawing)
                    {
                        if(!Allocate()) return false;
                        draw.Clear();
                        draw.SetRenderTarget(map);
                        draw.ClearRenderTarget(true,true,Color.white);
                        draw.SetGlobalMatrix(ToLamp,lamp);
                        draw.SetGlobalMatrix(ToClip,LampProjection());
                        drawing=true;
                    }
                    draw.SetGlobalVector(Pose,body.LampPose);
                    draw.SetGlobalVector(Reaction,body.Reaction);
                    draw.DrawRenderer(part,caster,0,0);
                }
            }
            if(!drawing) return false;
            draw.SetGlobalTexture(Texture,map);
            draw.SetGlobalFloat(On,1);
            return true;
        }

        void OnApplicationPause(bool value)
        {
            paused=value;
            if(value) Free();
        }

        void OnDisable()
        {
            RenderPipelineManager.beginCameraRendering-=Begin;
            if(current==this) current=null;
            Free();
        }

        void Free()
        {
            Shader.SetGlobalFloat(On,0);
            Shader.SetGlobalTexture(Texture,Texture2D.whiteTexture);
            draw?.Release();
            draw=null;
            if(map) map.Release();
            if(Application.isPlaying) { if(map) Destroy(map); if(caster) Destroy(caster); }
            else { if(map) DestroyImmediate(map); if(caster) DestroyImmediate(caster); }
            map=null;
            caster=null;
        }
    }
}
