using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public static class HauntSoundLogic
    {
        // The voice of each MonsterBody key; the clips are Resources/Audio/mon-<voice>-N.
        private static readonly Dictionary<string, string[]> Voices = new Dictionary<string, string[]>
        {
            ["growl"] = new[] { "minotaur", "cerberus", "brute", "hunter", "moult", "werewolf", "demon", "troll", "m-hound", "m-wolf" },
            ["moan"] = new[] { "hanged", "lamp", "darkness", "m-thrall", "m-zombie", "m-mummy", "m-shade" },
            ["hiss"] = new[] { "dracula", "spitter", "scarecrow", "m-grey", "m-root" },
            ["click"] = new[] { "queen", "m-spider" },
            ["metal"] = new[] { "talos", "mech", "mimic", "m-drone", "m-spiderbot" },
            ["stone"] = new[] { "guardian", "golem" },
            ["wet"] = new[] { "deep-one", "shoggoth", "star-spawn", "drowned", "leviathan", "kraken" },
            ["laugh"] = new[] { "crimson-jack", "clown", "fairy", "m-stalker", "m-imp", "m-gnome" },
            ["shriek"] = new[] { "llorona", "camazotz", "m-bat", "m-wraith", "m-wisp" },
            ["chant"] = new[] { "pharaoh", "sage", "m-cultist" },
        };

        /// <summary>Null for the decorations of RoomScares, which bring their own sounds.</summary>
        public static string VoiceOf(string key)
        {
            foreach (var voice in Voices) if (Array.IndexOf(voice.Value, key) >= 0) return "mon-" + voice.Key;
            return key == null || key.StartsWith("s-", StringComparison.Ordinal) ? null : "mon-growl";
        }

        /// <summary>0 calm to 1 at the end: the worse of health and Sanity. Drives breath and heart.</summary>
        public static float Fear(int hp, int hpMax, BagState bag)
        {
            float body = hp / (float)Mathf.Max(1, hpMax), mind = bag == null ? 1f : bag.sanity / (float)bag.sanityMax;
            return 1f - Mathf.Clamp01(Mathf.Min(body, mind));
        }

        /// <summary>Camazotz hunts by this phone's microphone: in his rounds it only shakes.</summary>
        public static bool Quiet(MinotaurView view) => view != null && view.IsCamazotzHaunt && BreatherShopLogic.IsRoundPhase(view.phase);

        /// <summary>True once for every attack the host announces against me. known holds the ones running now.</summary>
        public static bool NewAttackOnMe(JObject snapshot, string me, HashSet<string> known)
        {
            var running = new List<string>();
            if ((snapshot?["haunt"] as JObject)?["attacks"] is JArray attacks)
                foreach (JToken t in attacks)
                    if (t is JObject a && !string.IsNullOrEmpty(me) && BreatherShopLogic.SafeString(a["targetId"]) == me)
                        running.Add(BreatherShopLogic.SafeString(a["id"]) ?? "attack");
            bool fresh = running.Exists(id => !known.Contains(id));
            known.Clear();
            known.UnionWith(running);
            return fresh;
        }

        /// <summary>A creature the host told this phone about when no body stands in the room for it. Null: it said nothing.</summary>
        public static string Unplaced(MinotaurView view, List<MonsterSighting> seen)
        {
            HauntMonstersLogic.Read(view?.raw, view?.phase, seen);
            foreach (MonsterSighting m in seen) if (!m.stunned) return VoiceOf(m.key);
            if (seen.Count > 0) return null;
            JObject raw = view?.raw;
            foreach (JToken t in new[] { (raw?["haunt"] as JObject)?["boss"], raw?["creature"] })
                if (t is JObject o && !string.IsNullOrEmpty(BreatherShopLogic.SafeString(o["nodeId"]))) return "mon-growl";
            return null;
        }

        /// <summary>What a new snapshot of the bag sounds like; one sound, the most telling one.</summary>
        public static string OfBag(BagState before, BagState now)
        {
            foreach (BagItem was in before.items)
            {
                BagItem item = now.Find(was.instanceId);
                bool used = item == null ? was.instanceId == before.heldId && was.uses == 1 && now.here.Count <= before.here.Count
                    : item.uses < was.uses || was.readyInMs == 0 && item.readyInMs != 0;
                if (used) return was.target == "monster" ? "swing" : was.effect.Contains("Health") ? "eat" : "bless";
            }
            if (now.effects.Exists(e => !e.good && !before.effects.Exists(b => b.id == e.id))) return "curse";
            if (now.items.Exists(i => before.Find(i.instanceId) == null)) return "pick-up";
            if (before.items.Exists(i => now.Find(i.instanceId) == null)) return "drop";
            if (now.heldId != before.heldId) return "clasp";
            BagNote note = now.notes.Find(n => !before.notes.Exists(b => b.id == n.id));
            return note == null ? null : note.IsBrokenHack ? "curse" : note.kind == "whisper" ? "whisper" : note.kind == "truth" ? "reveal" : "page";
        }

        public static bool IsUse(string sound) => sound == "swing" || sound == "eat" || sound == "bless";
    }

    /// <summary>
    /// What is heard: the room, the player's own heart and breath, the monster from where it stands, and what happens to the player. Only
    /// ever from this player's own snapshot and from bodies already standing in the room. Plays through AmbientLaneMixer.
    /// </summary>
    public sealed class HauntSounds : MonoBehaviour
    {
        private const string OffKey = "haunt.sound.off", Folder = "Audio";
        private static HauntSounds one;

        /// <summary>When something last came out of the speaker that a microphone could take for a voice (unscaled time).</summary>
        public static float SpokeAt { get; private set; } = -100f;
        /// <summary>RAM-only decaying envelope of monster vocal clips for subtle creature lip-sync/reaction (0..1).</summary>
        public static float MonsterVoiceEnvelope { get; private set; }
        public static void MarkSpoke() { SpokeAt = Time.unscaledTime; }

        public static bool Off
        {
            get => PlayerPrefs.GetInt(OffKey, 0) == 1;
            set { PlayerPrefs.SetInt(OffKey, value ? 1 : 0); PlayerPrefs.Save(); AudioListener.volume = value ? 0f : 1f; }
        }

        private readonly Dictionary<string, List<AudioClip>> clips = new Dictionary<string, List<AudioClip>>();
        private readonly HashSet<string> attacks = new HashSet<string>();
        private readonly List<MonsterSighting> seen = new List<MonsterSighting>();
        private MinotaurClient client;
        private AmbientLaneMixer mixer;
        private RoomScares scares;
        private MinotaurView view;
        private AudioListener ear, spare;
        private AudioSource heart;
        private bool quiet, scared, wasDown;
        private int hp, coins, haunt = -1;
        private string phase;
        private float fear, nextCreak, nextVoice, nextLook, nextEar, nextBeat;
        private MonsterBody nearest;
        private Vector3 nearestAt;

        public void Bind(MinotaurClient c, AmbientLaneMixer m, RoomScares s)
        {
            client = c; mixer = m; scares = s;
            if (mixer == null || clips.Count > 0) return;
            foreach (AudioClip clip in Resources.LoadAll<AudioClip>(Folder))
            {
                string name = Regex.Replace(clip.name, @"-\d+$", "");
                if (!clips.TryGetValue(name, out var same)) clips[name] = same = new List<AudioClip>();
                same.Add(clip);
            }
            mixer.SetBed("fog", One("bed-house"), 0.9f);
            mixer.SetBed("rumble", One("bed-rumble"), 0.8f);
            mixer.SetBed("grain", One("bed-whispers"), 0.7f);
            mixer.FillEmptyLane("whispers", All("whisper"));
            mixer.SetSteps(All("step-wood"));
        }

        private AudioClip[] All(string name) => clips.TryGetValue(name, out var same) ? same.ToArray() : new AudioClip[0];
        private AudioClip One(string name) => clips.TryGetValue(name, out var same) ? same[UnityEngine.Random.Range(0, same.Count)] : null;

        private void Awake()
        {
            one = this;
            AudioListener.volume = Off ? 0f : 1f;
            heart = gameObject.AddComponent<AudioSource>();
            heart.playOnAwake = false; heart.loop = true; heart.spatialBlend = 0f;
            spare = gameObject.AddComponent<AudioListener>();
            spare.enabled = false;
        }

        private void OnDisable() { AudioListener.pause = false; }
        private void OnDestroy() { if (one == this) one = null; }

        /// <summary>name without its number: one of the variants. Silent while everything is paused and in Camazotz rounds.</summary>
        public static void Play(string name, float volume = 0.6f, Vector3? at = null)
        {
            if (one == null || one.mixer == null || one.quiet || AudioListener.pause) return;
            AudioClip clip = one.One(name);
            if (clip == null) return;
            if (at.HasValue) one.mixer.PlayFrom(clip, at.Value, volume); else one.mixer.PlayFlat(clip, volume);
            if (at.HasValue || name == "whisper" || name.StartsWith("mon-", StringComparison.Ordinal)) SpokeAt = Time.unscaledTime;
            if (name != null && name.StartsWith("mon-", StringComparison.Ordinal) && !Off && !(one.mixer != null && one.mixer.KidMode))
                MonsterVoiceEnvelope = Mathf.Max(MonsterVoiceEnvelope, Mathf.Clamp01(volume));
        }

        /// <summary>For a sound that may have to stop halfway. Null while everything is silent.</summary>
        public static AudioClip Clip(string name) => one == null || one.quiet || AudioListener.pause ? null : one.One(name);

        public static void Pulse(long milliseconds) { if (one != null && one.mixer != null) one.mixer.HapticPulse(milliseconds); }

        private void Update()
        {
            if (mixer == null) return;
            float now = Time.unscaledTime;
            MinotaurView latest = client != null ? client.View : null;
            bool here = SharedSessionControls.IsCurrent(client, latest), round = here && BreatherShopLogic.IsRoundPhase(latest.phase);
            // ALL-STOP, a lost room or a host that is away: everything holds its breath, and goes on where it was.
            AudioListener.pause = client != null && client.IsJoined && (client.Stopped || round && client.ActionsPaused);
            KeepAnEar();
            if (AudioListener.pause || mixer.KidMode || quiet) { MonsterVoiceEnvelope = 0f; if (AudioListener.pause) return; }
            else MonsterVoiceEnvelope = Mathf.MoveTowards(MonsterVoiceEnvelope, 0f, Time.unscaledDeltaTime * 1.4f);
            if (here && !ReferenceEquals(latest, view)) Read(latest);
            view = here ? latest : null;
            quiet = HauntSoundLogic.Quiet(view);

            bool inside = round && !quiet, between = here && (latest.phase == "PREP" || BreatherShopLogic.IsBreatherPhase(latest.phase));
            float late = round && latest.phase.Length > 1 ? (latest.phase[1] - '0') / 3f : 0f;
            mixer.SetLaneLevel("fog", inside ? 1f : between ? 0.6f : 0f);
            mixer.SetLaneLevel("rumble", inside ? Mathf.Clamp01(late) : 0f);
            mixer.SetLaneLevel("grain", inside ? Mathf.Clamp01((fear - 0.4f) / 0.5f) : 0f);
            mixer.SetStress(fear);
            scared = fear > (scared ? 0.45f : 0.55f);
            mixer.SetBreathing(inside ? One(scared ? "breath-scared" : "breath-calm") : null);
            Beat(inside && !latest.downed, now);
            if (!inside) { nextCreak = now + 6f; nextVoice = now + 3f; nearest = null; return; }

            bool listening = scares != null && scares.Active != RoomScare.None; // the microphone is on: nothing that sounds like a voice
            if (now >= nextLook) { nextLook = now + 0.5f; Look(); }
            if (now >= nextVoice && !listening) { nextVoice = now + UnityEngine.Random.Range(6f, 12f); Speak(); }
            if (now < nextCreak || listening) return;
            nextCreak = now + UnityEngine.Random.Range(14f, 32f) * (1.2f - 0.5f * fear);
            string[] house = { "creak", "creak", "creak", "knock", "drip", "scrape", "glass-tick" };
            Vector3 way = Quaternion.Euler(0f, UnityEngine.Random.Range(0f, 360f), 0f) * Vector3.forward * UnityEngine.Random.Range(2.5f, 4.5f);
            Play(house[UnityEngine.Random.Range(0, house.Length)], 0.5f, Ear + way);
        }

        private Vector3 Ear => ear != null ? ear.transform.position : transform.position;

        /// <summary>The ears sit on the AR camera; without one (lobby, scanning by QR) on this object, or the phone is deaf to its own buttons.</summary>
        private void KeepAnEar()
        {
            if (ear != null && ear.isActiveAndEnabled || Time.unscaledTime < nextEar) return;
            nextEar = Time.unscaledTime + 0.5f;
            ear = null;
            foreach (AudioListener other in FindObjectsOfType<AudioListener>()) if (other != spare && other.isActiveAndEnabled) ear = other;
            spare.enabled = ear == null;
        }

        private void Read(MinotaurView latest)
        {
            JObject you = latest.raw?["you"] as JObject;
            int purse = BreatherShopLogic.SafeInt(you?["coins"], 0);
            bool same = haunt == latest.hauntRevision, round = BreatherShopLogic.IsRoundPhase(latest.phase);
            bool aimed = HauntSoundLogic.NewAttackOnMe(latest.raw, client.PlayerId, attacks);
            quiet = HauntSoundLogic.Quiet(latest);
            if (same && round && phase == latest.phase)
            {
                if (latest.hp < hp)
                {
                    Play("hit", 0.9f);
                    Pulse(120);
                    if (!quiet) mixer.Scare(0.35f, 0.4f);
                }
                if (latest.downed && !wasDown) Play("bell", 0.7f);
                if (aimed) { Play("sting", 0.55f); Pulse(70); }
            }
            else if (same && round) Play("drum", 0.7f);
            else if (same && phase != latest.phase && BreatherShopLogic.IsBreatherPhase(latest.phase)) Play("bell", 0.6f);
            if (same && purse < coins && BreatherShopLogic.IsBreatherPhase(latest.phase)) Play("coins");
            haunt = latest.hauntRevision; phase = latest.phase; hp = latest.hp; wasDown = latest.downed; coins = purse;
            fear = HauntSoundLogic.Fear(you?["hp"] == null ? 100 : hp, BreatherShopLogic.SafeInt(you?["maxHp"], 100), BagState.Read(latest.raw));
        }

        /// <summary>Slow from a third of the way down, racing near the end. The phone beats along twice, then rests: no constant buzzing.</summary>
        private void Beat(bool on, float now)
        {
            float loud = on ? Mathf.Clamp01((fear - 0.3f) / 0.5f) * 0.9f : 0f;
            heart.volume = Mathf.MoveTowards(heart.volume, loud, Time.unscaledDeltaTime * 0.7f);
            if (heart.volume <= 0f) { if (heart.isPlaying) heart.Stop(); return; }
            AudioClip want = One(fear > 0.7f ? "heartbeat-fast" : "heartbeat-slow");
            if (heart.clip != want) { heart.clip = want; heart.Play(); }
            else if (!heart.isPlaying) heart.Play();
            if (!on || fear <= 0.7f || now < nextBeat) return;
            nextBeat = now + 12f;
            Pulse(28);
            Invoke(nameof(SecondBeat), 0.2f);
        }

        private void SecondBeat() { if (!AudioListener.pause) BadgeEditor.Buzz(20); }

        /// <summary>Finds the closest monster that stands in the room, and lets its steps be heard when it moved.</summary>
        private void Look()
        {
            MonsterBody before = nearest;
            nearest = null;
            float best = float.MaxValue;
            Vector3 at = default;
            foreach (MonsterBody body in FindObjectsOfType<MonsterBody>())
            {
                if (body.Stunned || body.Key == null || HauntSoundLogic.VoiceOf(body.Key) == null) continue;
                var skin = body.GetComponentInChildren<Renderer>();
                Vector3 middle = skin != null ? skin.bounds.center : body.transform.position;
                float far = (middle - Ear).sqrMagnitude;
                if (far < best) { best = far; nearest = body; at = middle; }
            }
            if (nearest == null) return;
            Vector3 moved = at - nearestAt;
            moved.y = 0f;
            if (nearest == before && nearest.Height > 1.3f && moved.magnitude > 0.35f && moved.magnitude < 3f) Play("step-heavy", 0.7f, at + Vector3.down * nearest.Height * 0.5f);
            nearestAt = at;
        }

        private void Speak()
        {
            if (nearest != null) { Play(HauntSoundLogic.VoiceOf(nearest.Key), 1f, nearestAt); return; }
            // The host named a creature, but this phone cannot place it: heard, from nowhere in particular. A made-up direction would be a lie.
            string voice = HauntSoundLogic.Unplaced(view, seen);
            if (voice != null) Play(voice, 0.18f);
        }
    }
}
