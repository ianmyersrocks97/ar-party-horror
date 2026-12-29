using Newtonsoft.Json.Linq;
using UnityEngine;
using ARPartyHorror.Haunt.Tutorial;

namespace ARPartyHorror.Haunt
{
    // Accessed only after CaseDirector validates the session, STOP generation, phase and clock.
    public sealed class EchoPlayback : System.IDisposable
    {
        struct Slot { public int id, time, tier; public bool motion; public string code; }
        readonly Slot[] slots = new Slot[3];
        readonly EchoFigure ghost = new EchoFigure();
        readonly EchoRoom room = new EchoRoom();
        int revision, haunt, count, consumed, active = -1;
        Matrix4x4 basis;
        Camera camera;
        float progress;
        public bool Approaching { get; private set; }
        public bool Ready { get; private set; }
        public int Active => active;
        public Vector3? Actor => active >= 0 && active < count && slots[active].motion ? (Vector3)basis.GetColumn(3) : (Vector3?)null;

        static int Number(JToken token) => token?.Type == JTokenType.Integer && token is JValue v &&
            v.Value is long l && l >= 0 && l <= int.MaxValue ? (int)l :
            token is JValue j && j.Value is int n && n >= 0 ? n : -1;
        static string Text(JToken token) => (token as JValue)?.Value as string;

        public static bool Decode(string code, out int id, out bool motion)
        {
            id = 0;
            motion = false;
            if (code == null || code.Length != 4 || (code[0] != 'A' && code[0] != 'R')) return false;
            for (int i=1; i<4; i++)
            {
                if (code[i] < '0' || code[i] > '9') return false;
                id = 10*id + code[i]-'0';
            }
            motion = code[0]=='A';
            return motion ? EchoPose.Sample(id, .5f, out _) : EchoRoom.Supports(id);
        }

        bool Read(MinotaurView view, CaseDirector director)
        {
            if (!(view.raw?["caseEcho"] is JObject item) || item.Count != 3 ||
                Number(item["revision"]) != director.Revision ||
                Text(item["round"]) != Text(view.raw["caseDirector"]?["round"]) ||
                !(item["cues"] is JArray cues) || cues.Count < 1 || cues.Count > 3) return false;
            if (revision != director.Revision || haunt != view.hauntRevision)
            {
                Stop();
                revision = director.Revision;
                haunt = view.hauntRevision;
                consumed = 0;
                count = 0;
            }
            // A downgrade may remove or re-time prepared slots on the first live frame.
            bool hasRoom = false;
            for(int i=0;i<cues.Count;i++)
            {
                if (!(cues[i] is JObject cue) || cue.Count != 3) return false;
                int at = Number(cue["atMs"]), tier = Number(cue["budget"]);
                if (at < 13000 || at > 65000 || (i>0 && at-slots[i-1].time<10000)) return false;
                string code=Text(cue["id"]);
                int id=slots[i].id;
                bool motion=slots[i].motion;
                if(code==null || (code!=slots[i].code && !Decode(code,out id,out motion))) return false;
                if (tier != (!motion && id>=26 && id<=50 ? 1 : 2) || (!motion && hasRoom)) return false;
                for(int j=0;j<i;j++) if(slots[j].id==id && slots[j].motion==motion) return false;
                if(!motion) hasRoom=true;
                slots[i] = new Slot { id=id, time=at, tier=tier, motion=motion, code=code };
            }
            count=cues.Count;
            return true;
        }

        public bool Update(MinotaurView view, CaseDirector director, Camera cam, int budget, bool free,
            RoomHauntEffects space = null, bool occupied = false, bool threatened = false)
        {
            Approaching = false;
            Ready = false;
            if (!Read(view,director)) { Stop(); return false; }
            bool ready = true;
            for(int i=0;i<count;i++)
            {
                var slot=slots[i];
                if(slot.motion)
                {
                    if (!director.Live || slot.time-director.ElapsedMs>1000) { ghost.Prepare(); ghost.Warm(cam); }
                    ready &= ghost.Geometry != null;
                }
                else
                {
                    if (!director.Live || slot.time-director.ElapsedMs>1000) { room.Prepare(slot.id); room.Warm(cam); }
                    ready &= room.Ready(slot.id);
                }
            }
            Ready=ready;
            if (!director.Live) { Stop(); return false; }
            int time = director.ElapsedMs;
            if (active >= 0)
            {
                if(active>=count || camera!=cam || !free || threatened || !cam || !cam.isActiveAndEnabled || budget<=0 ||
                    time-slots[active].time>=2400) Stop();
                else return Animate(Time.unscaledDeltaTime);
            }
            for (int i=consumed;i<count;i++)
            {
                var slot=slots[i];
                int age=time-slot.time;
                if(age < -1200) return false;
                if(age>850) { consumed=i+1; continue; }
                bool allowed = free && budget >= slot.tier && cam && cam.isActiveAndEnabled;
                Approaching = allowed && !threatened;
                if(age < 0) return Approaching && age>=-400 && !occupied;
                // Never resurrect an unsafe cue. A retreating ambient figure or
                // a slightly off-screen placement gets a short grace window.
                if(!allowed) { consumed=i+1; return false; }
                if(occupied || threatened) return false;
                if(slot.motion)
                {
                    var eye=cam.transform.position;
                    var forward=Vector3.ProjectOnPlane(cam.transform.forward,Vector3.up);
                    if (forward.sqrMagnitude < .48f || !ghost.Geometry) return false;
                    var ray=Quaternion.Euler(0,i==0 ? -8 : 8,0)*forward.normalized;
                    float range=space ? TutorialRoom.Reach(space.Memory.Scan,eye,ray,2.7f) : 2.7f;
                    if(range<2.18f) return false;
                    var at=eye+ray*(range-.26f);
                    at.y=space ? TutorialRoom.Floor(space.Memory.Scan,eye) : eye.y-1.4f;
                    var chest=cam.WorldToViewportPoint(at+Vector3.up*1.1f);
                    if(chest.z<=0 || chest.x<.1f || chest.x>.9f || chest.y<.12f || chest.y>.88f) return false;
                    basis=Matrix4x4.TRS(at,Quaternion.LookRotation(-ray),Vector3.one*.83f);
                }
                else if(!room.Play(slot.id,cam,HauntSoundLogic.Quiet(view))) return false;
                active=i;
                consumed=i+1;
                camera=cam;
                progress=age*.001f;
                return Animate(0);
            }
            return false;
        }

        // Once triggered, interpolation is local and monotone even on jittery Wi-Fi.
        bool Animate(float dt)
        {
            progress+=dt;
            float t=progress/2.4f;
            if(t>=1) { Stop(); return false; }
            var slot=slots[active];
            if(slot.motion)
            {
                Vector3 delta=(Vector3)basis.GetColumn(3)-camera.transform.position;
                delta.y=0;
                if(delta.sqrMagnitude < 1.85f*1.85f || !ghost.Draw(camera,basis,slot.id,t)) { Stop(); return false; }
            }
            else room.Tick(t);
            return true;
        }

        public void Stop() { if(active>=0) room.Stop(); active=-1; camera=null; Approaching=false; }
        public void Dispose() { Stop(); room.Dispose(); ghost.Dispose(); }
    }
}
