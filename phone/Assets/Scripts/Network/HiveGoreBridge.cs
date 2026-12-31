using System;
using ARPartyHorror.Haunt.Bodycam;
using ARPartyHorror.Spatial;
using UnityEngine.Rendering;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    [Serializable] public sealed class HiveGoreTrigger
    {
        public string @event="gore_trigger", type, source;
        public float[] position, normal;
        public float force;
        public bool Valid(string expected)
        {
            if (@event!="gore_trigger" || source!=expected || (type!="slice" && type!="gib" && type!="splatter" && type!="tear")
                || !(force>0 && force<=40) || position?.Length!=3 || normal?.Length!=3) return false;
            for(int i=0;i<3;i++) if(!(Mathf.Abs(position[i])<=32)) return false;
            return Mathf.Abs(Read(normal).magnitude-1)<.02f;
        }
        // Right-handed room metres on the wire. Unity's forward axis is reversed.
        public static float[] Write(Vector3 v)=>new[]{v.x,v.y,-v.z};
        public static Vector3 Read(float[] v)=>new Vector3(v[0],v[1],-v[2]);
    }

    [Serializable] public sealed class HiveGorePacket
    {
        public string window;
        public HiveGoreTrigger trigger;
    }

    public sealed class HiveGoreBridge : IDisposable
    {
        readonly MinotaurClient client;
        readonly ARLimbDismemberer limbs=new ARLimbDismemberer();
        readonly GoreLimbRoom surfaces=new GoreLimbRoom();
        ARBloodDecalPool decals;
        HiveGorePacket pending;
        string window;
        float nextSync, nextImpact, received;
        bool lead;
        Matrix4x4 toRoom;
        RoomLocationTracker tracker;
        Material depthProxy;
        RenderTexture receiver;
        CommandBuffer proxyDraw;
        static readonly int ReceiverDepth=Shader.PropertyToID("_HauntReceiverDepth");
        static readonly int ReceiverVP=Shader.PropertyToID("_ReceiverVP");
        bool DrawProxy(Camera camera,Mesh mesh)
        {
            if(!depthProxy || depthProxy.passCount<2 || !SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.RHalf)) return false;
            if(!receiver)
            {
                receiver=new RenderTexture(256,384,16,RenderTextureFormat.RHalf,RenderTextureReadWrite.Linear)
                    {name="Haunt receiver depth",filterMode=FilterMode.Point,hideFlags=HideFlags.DontSave};
                proxyDraw=new CommandBuffer{name="Haunt scan receiver"};
            }
            if(!receiver.IsCreated() && !receiver.Create())return false;
            var vp=GL.GetGPUProjectionMatrix(camera.projectionMatrix,true)*camera.worldToCameraMatrix;
            proxyDraw.Clear();
            proxyDraw.SetRenderTarget(receiver);
            proxyDraw.ClearRenderTarget(true,true,Color.clear);
            proxyDraw.SetGlobalMatrix(ReceiverVP,vp);
            proxyDraw.DrawMesh(mesh,Matrix4x4.identity,depthProxy,0,1);
            var old=RenderTexture.active;
            try { Graphics.ExecuteCommandBuffer(proxyDraw); }
            finally { RenderTexture.active=old; }
            Shader.SetGlobalTexture(ReceiverDepth,receiver);
            return true;
        }
        float still, lastFrame;
        Vector3 previous;
        bool proxyOn;
        static readonly int Relight=Shader.PropertyToID("_HauntRelight");
        static readonly int Bulb=Shader.PropertyToID("_HauntBulbPosition");

        // Relighting also works in games that never pair with a desktop or enable impacts.
        void LightRoom(RoomLocationTracker location,Camera camera,bool active)
        {
            bool on=active && location.DirectorTier>=2 && BodycamDarknessSettings.BodycamEnabled;
            if(!on)
            {
                if(proxyOn) surfaces.Clear();
                proxyOn=false; still=0;
                Shader.SetGlobalVector(Relight,Vector4.zero);
                return;
            }
            var eye=camera.transform.position;
            float dt=Time.unscaledTime-lastFrame;
            still=dt>0 && dt<.15f && (eye-previous).sqrMagnitude<.01f*dt*dt ? Mathf.Min(1,still+dt) : 0;
            previous=eye;lastFrame=Time.unscaledTime;
            var bulb=location.Layers.Shown.MultiplyPoint3x4(new Vector3(0,2.24f,0));
            Shader.SetGlobalVector(Bulb,new Vector4(bulb.x,bulb.y,bulb.z,1));
            bool hasDepth=BodycamDarknessSettings.EnvironmentDepthTexture!=null && BodycamDarknessSettings.HasDisplayMatrix;
            proxyOn=!hasDepth;
            bool measured=false;
            if(proxyOn)
            {
                if(Time.unscaledTime>=nextSync)
                {
                    surfaces.Sync(location.Seen?.Invoke(),eye);
                    nextSync=Time.unscaledTime+.5f;
                }
                var collider=surfaces.Collider;
                if(collider && collider.enabled && collider.gameObject.activeInHierarchy && collider.sharedMesh)
                {
                    if(!depthProxy && Resources.Load<Shader>("HauntScanDepth") is Shader shader)
                        depthProxy=new Material(shader){hideFlags=HideFlags.DontSave};
                    measured=DrawProxy(camera,collider.sharedMesh);
                    if(measured) Graphics.DrawMesh(collider.sharedMesh,Matrix4x4.identity,depthProxy,2,camera,
                        0,null,ShadowCastingMode.Off,true,null,LightProbeUsage.Off);
                }
            }
            Shader.SetGlobalVector(Relight,new Vector4(1,Mathf.SmoothStep(0,1,still),measured?1:0,0));
        }
        public HiveGoreBridge(MinotaurClient client)
        {
            this.client=client;
            client.GoreReceived+=Receive;
            limbs.Impact=(p,n)=>{ if(window!=null) decals.Stamp(p,n,6); };
        }
        void Receive(HiveGorePacket packet)
        {
            if(window==null || packet?.window!=window || packet.trigger?.Valid("troll_os")!=true) return;
            pending=packet;
            received=Time.unscaledTime;
        }
        public void Tick(MinotaurView view,RoomLocationTracker location, Camera camera,bool located)
        {
            bool active=located && camera && client.IsCurrentSession(view) && !client.ActionsPaused &&
                !BodycamDarknessSettings.KidMode && view.stopGeneration==client.StopGeneration &&
                (view.phase=="R1"||view.phase=="R2"||view.phase=="R3");
            LightRoom(location,camera,active);
            string key=active ? view.raw?["goreWindow"]?.Value<string>() : null;
            if(key==null || key.Length!=24 || !location.GameLocation.TryGetWorldToRoomMatrix(out toRoom)) { Clear();return; }
            if(window!=key || location!=tracker || (decals!=null && decals.Camera!=camera))
            {
                Clear();
                tracker=location;
                window=key;
                if(decals==null) decals=new ARBloodDecalPool();
                decals.Camera=camera;
            }
            lead=view.raw?["goreLead"]?.Value<bool>()==true;
            if(pending!=null && Time.unscaledTime-received<.35f)
            {
                var e=pending.trigger;
                Matrix4x4 world=toRoom.inverse;
                Vector3 p=world.MultiplyPoint3x4(HiveGoreTrigger.Read(e.position));
                if((p-camera.transform.position).sqrMagnitude<=64)
                    Play(null,e.type,p,world.MultiplyVector(HiveGoreTrigger.Read(e.normal)).normalized,e.force,false);
            }
            pending=null;
            if(limbs.ActiveCount>0 && Time.unscaledTime>=nextSync) Sync(camera.transform.position);
            limbs.Tick(Time.unscaledDeltaTime);
            decals.Tick(Time.unscaledDeltaTime);
        }
        void Sync(Vector3 focus)
        {
            surfaces.Sync(tracker.Seen?.Invoke(),focus);
            nextSync=Time.unscaledTime+.5f;
        }
        // Never treat a missing enemy, hidden model, wave reset or changed node as a death.
        public static string Transition(JObject old,JObject now)
        {
            if(old==null || now==null || old["id"]?.Type!=JTokenType.String || (string)old["id"]!=(string)now["id"] ||
                (bool?)old["alive"]==false) return null;
            float? before=(float?)old["health"] ?? (float?)old["hp"];
            float? after=(float?)now["health"] ?? (float?)now["hp"];
            if(before<=0) return null;
            if(((bool?)now["alive"]==false && ((bool?)old["alive"]==true || before>0)) || (before>0 && after<=0)) return "gib";
            return after<before ? "splatter" : null;
        }
        public void Hit(MonsterBody body,string type)
        {
            if(window==null || type==null || !body || !body.gameObject.activeInHierarchy) return;
            Vector3 point=body.Feet+Vector3.up*Mathf.Clamp(body.Height*.53f,.15f,1.6f);
            Vector3 dir=point-decals.Camera.transform.position;
            if(dir.sqrMagnitude>.01f) Play(body,type,point,dir.normalized,type=="gib"?13:6,lead);
        }
        void Play(MonsterBody body,string type,Vector3 point,Vector3 normal,float force,bool emit)
        {
            if(HauntStyle.HitReaction!="gore_default") return;   // the style has its own hit effect
            if(Time.unscaledTime<nextImpact)return;
            nextImpact=Time.unscaledTime+.15f;
            if(!body && !emit) body=MonsterReactions.ImpactAt(point);
            if(Time.unscaledTime>=nextSync) Sync(point);
            var scan=tracker.Seen?.Invoke();
            if(scan!=null && scan.hasFloor)
                decals.Stamp(new Vector3(point.x,scan.floorY,point.z),Vector3.up,force);
            if(Physics.Raycast(point,normal,out RaycastHit hit,1.8f,1<<2,QueryTriggerInteraction.Ignore) && !hit.rigidbody)
                decals.Stamp(hit.point,hit.normal,force);
            if(type!="splatter" && tracker.DirectorTier>=2) limbs.BurstAt(body,point,normal,force,type=="gib");
            if(!emit)return;
            var trigger=new HiveGoreTrigger{type=type,source="haunt_ar",force=force,
                position=HiveGoreTrigger.Write(toRoom.MultiplyPoint3x4(point)),
                normal=HiveGoreTrigger.Write(toRoom.MultiplyVector(normal).normalized)};
            if(trigger.Valid("haunt_ar")) client.SendGore(new HiveGorePacket{window=window,trigger=trigger});
        }
        public void Clear()
        {
            if(window==null)return;
            pending=null;window=null;tracker=null;nextSync=nextImpact=0;
            limbs.Clear();decals?.Clear();surfaces.Clear();
        }
        public void Dispose()
        {
            client.GoreReceived-=Receive;
            Shader.SetGlobalVector(Relight,Vector4.zero);
            if(depthProxy) UnityEngine.Object.Destroy(depthProxy);
            proxyDraw?.Release();
            if(receiver)
            {
                Shader.SetGlobalTexture(ReceiverDepth,Texture2D.blackTexture);
                receiver.Release();
                UnityEngine.Object.Destroy(receiver);
            }
            Clear();limbs.Dispose();decals?.Dispose();surfaces.Dispose();
        }
    }
}
